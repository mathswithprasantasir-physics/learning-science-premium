// api/download.js
import { prisma } from '../lib/db.js';
import fs from 'fs';
import path from 'path';

export default async function handler(req, res) {
  const { token } = req.query;

  if (!token) {
    return res.status(400).send('Token required');
  }

  try {
    const accessToken = await prisma.accessToken.findFirst({
      where: { token, isActive: true }
    });

    if (!accessToken) {
      return res.status(403).send('Invalid or expired download token.');
    }

    // Log download
    await prisma.download.create({
      data: {
        userId: accessToken.userId,
        postId: accessToken.postId,
        postTitle: `Chapter Notes (${accessToken.postId})`,
        downloadedAt: new Date()
      }
    });

    // Find post file
    const postsDir = path.join(process.cwd(), 'data', 'posts');
    let postData = null;

    const classes = fs.readdirSync(postsDir);
    for (const cls of classes) {
      const classPath = path.join(postsDir, cls);
      if (!fs.statSync(classPath).isDirectory()) continue;

      const subjects = fs.readdirSync(classPath);
      for (const sub of subjects) {
        const subjectPath = path.join(classPath, sub);
        if (!fs.statSync(subjectPath).isDirectory()) continue;

        const filePath = path.join(subjectPath, `${accessToken.postId}.json`);
        if (fs.existsSync(filePath)) {
          postData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          break;
        }
      }
      if (postData) break;
    }

    const title = postData ? postData.title : accessToken.postId;
    const content = postData ? postData.fullContent : 'Full notes content';

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${accessToken.postId}-notes.txt"`);
    res.send(`=== ${title} ===\n\n${content}\n\nDownloaded from Physics Premium.`);
  } catch (error) {
    console.error('Download error:', error);
    res.status(500).send('Error preparing download.');
  }
}
