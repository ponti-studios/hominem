import { Hono } from 'hono';

import {
  completeFileUpload,
  deleteFile,
  getFileUrl,
  listFiles,
  requestFileUpload,
  uploadFile,
} from '../../application/files.service';
import { listFilesInputSchema, listFilesOutputSchema } from '../../schemas/files.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { rateLimitMiddleware } from '../middleware/rate-limit';
import { zValidator } from '../validator';

// Thin adapter: validate HTTP input, call the application service, return its DTOs.
export const filesRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  // Step 1 of a direct upload: reserve a pending row and hand back a short-lived presigned PUT.
  // The browser/app sends bytes straight to R2 (into quarantine); nothing is trusted until /complete.
  .post(
    '/uploads',
    rateLimitMiddleware({ bucket: 'file-upload-init', windowSec: 3600, max: 60 }),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const input = await c.req.json().catch(() => null);
      return c.json(await requestFileUpload(userId, input));
    },
  )
  // Step 2: the client says it's done. We check the object ourselves (size, magic bytes), promote
  // it out of quarantine, and only then does the file exist as far as the rest of the app cares.
  .post('/uploads/:fileId/complete', async (c) => {
    const file = await completeFileUpload(c.get('auth')!.userId, c.req.param('fileId'));
    return c.json({
      success: true,
      file,
      message: 'File uploaded successfully',
    });
  })
  // A fresh signed URL on demand, for when one handed out earlier has expired.
  .get('/:fileId/url', async (c) => {
    const url = await getFileUrl(c.get('auth')!.userId, c.req.param('fileId'));
    return c.json({ url });
  })
  .get('/', zValidator('query', listFilesInputSchema), async (c) => {
    const page = await listFiles(c.get('auth')!.userId, c.req.valid('query'));
    return c.json(listFilesOutputSchema.parse(page));
  })
  .delete('/:fileId', async (c) => {
    await deleteFile(c.get('auth')!.userId, c.req.param('fileId'));
    return c.json({ success: true, message: 'File deleted successfully' });
  })
  .post('/', async (c) => {
    const body = await c.req.parseBody();
    const file = await uploadFile(c.get('auth')!.userId, {
      file: body.file,
      ...(typeof body.originalName === 'string' ? { originalName: body.originalName } : {}),
      ...(typeof body.mimetype === 'string' ? { mimetype: body.mimetype } : {}),
    });
    return c.json({
      success: true,
      file,
      message: 'File uploaded successfully',
    });
  });
