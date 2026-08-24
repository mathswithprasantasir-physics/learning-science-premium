// api/auth/forgot-password.js
import { prisma } from '../../lib/db.js';
import crypto from 'crypto';

export default async function handler(req, res) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    const user = await prisma.user.findUnique({
      where: { email }
    });

    if (!user) {
      // Return success even if user doesn't exist to prevent email enumeration
      return res.status(200).json({ 
        success: true, 
        message: 'If an account with that email exists, a reset link has been sent.' 
      });
    }

    // Generate secure token
    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    const expiresAt = new Date(Date.now() + 3600000); // 1 hour

    // Save token to DB
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        token: tokenHash,
        expiresAt: expiresAt,
      }
    });

    // Create the reset link
    const resetLink = `https://${req.headers.host || 'localhost:3000'}/reset-password.html?token=${resetToken}`;

    // Note: Since SMTP is not configured, we just log it to the console.
    // In a production app, use nodemailer (installed) with SES/SendGrid/SMTP to send the email.
    console.log('====================================================');
    console.log('PASSWORD RESET LINK GENERATED (Dev Mode):');
    console.log(resetLink);
    console.log('====================================================');

    res.status(200).json({
      success: true,
      message: 'If an account with that email exists, a reset link has been sent. Check the server console in dev mode.'
    });

  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Failed to process request' });
  }
}
