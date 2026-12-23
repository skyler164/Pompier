export interface StreetRecord {
  id: string;
  name: string;
  postcode: string;
  city?: string;
  lat: number;
  lng: number;
  importance?: number;
  distance?: number | null;
  quartier?: string | null;
}

export type MasteryStatus = 'to_review' | 'learning' | 'mastered';

export interface ProgressEntry {
  street: StreetRecord;
  status: MasteryStatus;
  attempts: number;
  correct: number;
  lastReviewedAt: string;
}

export type ProgressMap = Record<string, ProgressEntry>;

export type ActiveTab = 'map' | 'quiz' | 'list';

export type QuizMode = 'identify' | 'locate';

export type SectorFilter = 'all' | '76600' | '76610' | '76620' | 'review';

export type MapLayerType = 'roadmap' | 'hybrid';

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

export interface StreetGeometry {
  paths: Array<Array<LatLngLiteral>>;
  quartier: string | null;
}

export interface QuizQuestion {
  target: StreetRecord;
  options: StreetRecord[];
  mode: QuizMode;
}

export interface QuizResult {
  question: QuizQuestion;
  isCorrect: boolean;
  isClose?: boolean;
  selectedId?: string;
  guessPoint?: LatLngLiteral;
  distanceMeters?: number;
  matchedStreetName?: string | null;
}
