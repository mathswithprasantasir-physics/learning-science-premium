// api/dashboard/index.js
import { prisma } from '../../lib/db.js';
import { getUserFromRequest } from '../../lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const user = getUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const purchases = await prisma.purchase.findMany({
      where: { userId: user.userId }
    });

    const downloads = await prisma.download.findMany({
      where: { userId: user.userId }
    });

    const accessTokens = await prisma.accessToken.findMany({
      where: { userId: user.userId, isActive: true }
    });

    const totalSpent = purchases.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const recentPurchases = purchases.map(p => ({
      id: p.id,
      postId: p.postId,
      postTitle: p.postTitle,
      postClass: p.postClass,
      postSubject: p.postSubject,
      amount: p.amount,
      purchasedAt: p.purchasedAt
    }));

    res.status(200).json({
      success: true,
      totalPurchases: purchases.length,
      totalDownloads: downloads.length,
      totalSpent,
      activeTokens: accessTokens.length,
      recentPurchases
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to load dashboard data' });
  }
}
