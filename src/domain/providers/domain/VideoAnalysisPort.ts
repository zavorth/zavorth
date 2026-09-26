export interface VideoAnalysisResult {
  analysisText: string;
  source: string;
  warnings: string[];
}

/** Legacy type alias for full backward compatibility across existing services and tests. */
export type GeminiVideoAnalysis = VideoAnalysisResult;

export interface TextSectionInput {
  label: string;
  text: string;
}

export interface IVideoAnalysisProvider {
  isEnabled(): boolean;
  analyzeYouTubeUrl(videoUrl: string, titleHint?: string): Promise<VideoAnalysisResult | null>;
  analyzeLocalVideo(filePath: string, mimeType: string, titleHint?: string): Promise<VideoAnalysisResult | null>;
  analyzeLocalAudio(filePath: string, mimeType: string, titleHint?: string): Promise<VideoAnalysisResult | null>;
  summarizeTextSections?(sections: TextSectionInput[], titleHint?: string): Promise<VideoAnalysisResult | null>;
}
