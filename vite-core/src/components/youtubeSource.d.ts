export type YouTubeSource = { videoId: string; playlistId: string };

export function parseYouTubeSource(input: string): YouTubeSource | null;
export function buildYouTubeEmbedUrl(input: string, loopMode?: 'none' | 'one' | 'all', muted?: boolean, options?: { autoplay?: boolean; origin?: string }): string;
