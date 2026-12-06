import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';

// https://vitejs.dev/config
export default defineConfig({
  plugins: [
    react({}),
    {
      name: 'quick-update-production-csp',
      apply: 'build',
      transformIndexHtml(html) {
        const startupScript = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
        if (!startupScript) throw new Error('The appearance startup script is missing.');
        const hash = createHash('sha256').update(startupScript.replace(/\r\n?/g, '\n')).digest('base64');
        return html
          .replace("script-src 'self' 'unsafe-inline'", `script-src 'self' 'sha256-${hash}'`)
          .replace(/connect-src [^;]+/, "connect-src 'none'; frame-src 'none'")
          .replace("base-uri 'self'", "base-uri 'none'");
      },
    },
  ],
});
