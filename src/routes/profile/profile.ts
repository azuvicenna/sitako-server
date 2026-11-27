import { Router } from 'express';

import { verifyAuth } from '@/middlewares/auth.middleware';
import { upload } from '@/middlewares/upload.middleware';
import { getMyProfile, updateMyProfile } from '@/controllers/profile/profile.controller';

const router: Router = Router();
const fotoUpload = upload.single('foto');

router.use(verifyAuth);

router.get('/me', getMyProfile);
router.put('/me', fotoUpload, updateMyProfile);

export default router;
