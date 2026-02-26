
import { UserProfile } from './types';

export const DEFAULT_PROFILE: UserProfile = {
  name: 'Bạn',
  buddyName: 'Buddy',
  mode: 'Polite', // Updated default
  mood: 'Bình thường 🙂 (50%)',
  strengths: [],
  weaknesses: [],
  interests: [],
  personalInterests: [],
  dislikes: [],
  lastUpdate: new Date().toLocaleDateString('vi-VN'),
  healthHistory: [],
  gratitudeHistory: [],
};
