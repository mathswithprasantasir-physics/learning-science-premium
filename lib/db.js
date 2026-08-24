// lib/db.js
import { PrismaClient } from '@prisma/client';

let realPrisma = null;
if (process.env.DATABASE_URL) {
  try {
    realPrisma = new PrismaClient();
  } catch (e) {
    console.warn('[AI Studio] PrismaClient initialization failed:', e.message);
  }
}

// In-memory data store for fallback
const inMemoryStore = {
  users: [
    {
      id: 1,
      email: 'student@example.com',
      // hashed 'password123'
      passwordHash: '$2a$10$w85m3B3P1gR67XvWvJgU1eh2v7P4mE6y1Hq3jQJ5hB0m9p.J8LwGy',
      fullName: 'Demo Student',
      phone: '9876543210',
      createdAt: new Date(),
      lastLogin: new Date(),
      isAdmin: false,
      isActive: true,
    }
  ],
  purchases: [],
  downloads: [],
  accessTokens: [],
  paymentLogs: [],
};

const nextId = { users: 2, purchases: 1, downloads: 1, accessTokens: 1, paymentLogs: 1 };

function createModelHandler(modelName, collectionName) {
  return {
    findUnique: async ({ where }) => {
      const col = inMemoryStore[collectionName] || [];
      return col.find(item => {
        for (const [k, v] of Object.entries(where || {})) {
          if (item[k] !== v) return false;
        }
        return true;
      }) || null;
    },
    findFirst: async ({ where } = {}) => {
      const col = inMemoryStore[collectionName] || [];
      if (!where) return col[0] || null;
      return col.find(item => {
        for (const [k, v] of Object.entries(where || {})) {
          if (item[k] !== v) return false;
        }
        return true;
      }) || null;
    },
    findMany: async ({ where, orderBy } = {}) => {
      let col = inMemoryStore[collectionName] || [];
      if (where) {
        col = col.filter(item => {
          for (const [k, v] of Object.entries(where)) {
            if (item[k] !== v) return false;
          }
          return true;
        });
      }
      return [...col];
    },
    create: async ({ data, select }) => {
      if (!nextId[collectionName]) nextId[collectionName] = 1;
      const id = nextId[collectionName]++;
      const newItem = { id, createdAt: new Date(), ...data };
      if (!inMemoryStore[collectionName]) inMemoryStore[collectionName] = [];
      inMemoryStore[collectionName].push(newItem);
      if (select) {
        const res = {};
        for (const k of Object.keys(select)) {
          if (select[k]) res[k] = newItem[k];
        }
        return res;
      }
      return newItem;
    },
    update: async ({ where, data }) => {
      const item = await createModelHandler(modelName, collectionName).findUnique({ where });
      if (!item) throw new Error(`${modelName} record not found for update`);
      Object.assign(item, data);
      return item;
    },
    delete: async ({ where }) => {
      const idx = (inMemoryStore[collectionName] || []).findIndex(item => {
        for (const [k, v] of Object.entries(where || {})) {
          if (item[k] !== v) return false;
        }
        return true;
      });
      if (idx !== -1) {
        return inMemoryStore[collectionName].splice(idx, 1)[0];
      }
      return {};
    },
    count: async ({ where } = {}) => {
      const items = await createModelHandler(modelName, collectionName).findMany({ where });
      return items.length;
    }
  };
}

const mockPrisma = {
  user: createModelHandler('User', 'users'),
  purchase: createModelHandler('Purchase', 'purchases'),
  download: createModelHandler('Download', 'downloads'),
  accessToken: createModelHandler('AccessToken', 'accessTokens'),
  paymentLog: createModelHandler('PaymentLog', 'paymentLogs'),
  $connect: async () => true,
  $disconnect: async () => true,
};

// Create a robust proxy that gracefully falls back per-method invocation
export const prisma = new Proxy(mockPrisma, {
  get(target, prop) {
    if (prop === '$connect' || prop === '$disconnect') {
      return async () => {
        if (realPrisma) await realPrisma[prop]();
        return target[prop]();
      };
    }
    
    // Check if realPrisma has the model
    if (realPrisma && prop in realPrisma) {
      const realModel = realPrisma[prop];
      const mockModel = target[prop] || createModelHandler(String(prop), String(prop));
      
      // If it's a model (like prisma.user), wrap its methods
      if (typeof realModel === 'object') {
        return new Proxy(realModel, {
          get(modelTarget, modelProp) {
            const originalMethod = modelTarget[modelProp];
            if (typeof originalMethod === 'function') {
              return async (...args) => {
                try {
                  // Attempt real DB query
                  return await originalMethod.apply(modelTarget, args);
                } catch (e) {
                  console.warn(`[DB Fallback] Prisma error on ${String(prop)}.${String(modelProp)}:`, e.name, e.message);
                  // Fallback to local store
                  if (typeof mockModel[modelProp] === 'function') {
                    return await mockModel[modelProp].apply(mockModel, args);
                  }
                  throw e;
                }
              };
            }
            return originalMethod;
          }
        });
      }
    }
    return target[prop] || createModelHandler(String(prop), String(prop));
  }
});
