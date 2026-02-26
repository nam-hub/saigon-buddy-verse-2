
export type MoodMode = 'TeenBad' | 'TeenNoBad' | 'Friendly' | 'Polite';

export interface HealthEntry {
  date: string;
  sleep: number;
  water: number;
  moodLevel: number; // 1-5
  moodEmoji: string;
}

export interface GratitudeEntry {
  id: string;
  date: string;
  items: string[];
}

export interface BingoState {
  board: (string | null)[];
  buddyBoard: (string | null)[];
  userChecked: number[];
  buddyChecked: number[];
  winner: 'user' | 'buddy' | null;
}

export interface UserProfile {
  name: string;
  buddyName: string;
  mode: MoodMode;
  mood: string;
  strengths: string[];
  weaknesses: string[];
  interests: string[];
  personalInterests: string[];
  dislikes: string[];
  lastUpdate: string;
  healthHistory: HealthEntry[]; // Persistent health check-ins
  gratitudeHistory: GratitudeEntry[];
}

export interface Message {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: Date;
}

export interface MoodEntry {
  date: string;
  value: number; // 0-100
  emoji: string;
  hasData: boolean;
}

export interface DiaryEntry {
  id: string;
  date: string;
  content: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  createdAt: string;
}
