import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/privacy', '/terms', '/cookies', '/og-image.png', '/brand/'],
        disallow: ['/api/', '/settings', '/profile', '/tracker', '/reminders', '/saved', '/ai-reports', '/notifications'],
      },
    ],
  };
}
