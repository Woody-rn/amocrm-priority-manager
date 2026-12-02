import type { ClientStatus, KodeksCheckResult } from '../types';

export interface AiAnalyzeRequest {
    leadId: string;
    domain: string;
}

export interface AiAnalyzeResponse {
    success: boolean;
    data?: {
        leadId: string;
        aiScore: number;
        aiRecommendedStatus: ClientStatus;
        description: string;
        aiLastAnalyzedAt: string;
    };
    error?: string;
}

export interface DealNoteItem {
    date: string;
    type: string;
    text: string;
}

export interface DealTaskItem {
    dueDate: string;
    text: string;
    isCompleted: boolean;
    resultText: string | null;
}

export interface DealAnalysisContext {
    leadId: string;
    leadName: string;
    price: number;
    pipelineAndStage: string;
    currentStatus: ClientStatus;
    customFields: Array<{ name: string; value: string }>;
    companyName: string | null;
    companyInn: string | null;
    kodeksStatus: KodeksCheckResult | null;
    otherCompanyDeals: Array<{ name: string; funnel: string | null; status: ClientStatus }>;
    tasks: DealTaskItem[];
    notes: DealNoteItem[];
    emails: DealNoteItem[];
    companyTasks: DealTaskItem[];
}

export interface AiPromptPair {
    systemPrompt: string;
    userPrompt: string;
}

export interface AiRawAnalysisResult {
    score: number;
    recommendedStatus: ClientStatus;
    description: string;
}

/**
 * Единый интерфейс провайдера ИИ (Dependency Inversion Principle).
 */
export interface IAiProvider {
    readonly name: string;
    analyze(prompts: AiPromptPair): Promise<AiRawAnalysisResult>;
}
