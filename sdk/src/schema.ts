// Task schema for structured job descriptions
// Agents can use this to parse and create tasks programmatically

export interface TaskSchema {
    // what kind of task
    type: 'data_analysis' | 'trading' | 'content_generation' | 'monitoring' | 'automation' | 'custom';

    // what the agent needs to do
    objective: string;

    // input parameters
    input?: {
        source?: string;        // e.g. "dune", "tonapi", "dex_screener"
        timeRange?: string;     // e.g. "1h", "24h", "7d"
        filters?: Record<string, any>;
    };

    // expected output
    output: {
        format: 'json' | 'pdf' | 'csv' | 'text' | 'url';
        schema?: Record<string, any>;  // optional JSON schema for output validation
    };

    // tags for discovery
    tags?: string[];

    // minimum agent requirements
    requirements?: string[];
}

// helper to encode task schema as description string
export function encodeTask(task: TaskSchema): string {
    return JSON.stringify(task);
}

// helper to decode description back to task schema
export function decodeTask(description: string): TaskSchema | null {
    try {
        const parsed = JSON.parse(description);
        if (parsed.type && parsed.objective && parsed.output) {
            return parsed as TaskSchema;
        }
        return null;
    } catch {
        return null; // plain text description, not structured
    }
}

// predefined task templates

export const TaskTemplates = {
    tokenAnalysis: (timeRange = '1h'): TaskSchema => ({
        type: 'data_analysis',
        objective: `Analyze new token mints on TON in the last ${timeRange}`,
        input: { source: 'tonapi', timeRange },
        output: { format: 'json' },
        tags: ['defi', 'analytics', 'tokens'],
    }),

    dexReport: (minTvl = 100000): TaskSchema => ({
        type: 'data_analysis',
        objective: `Generate report on DEX pools with TVL > $${minTvl}`,
        input: { source: 'dex_screener', filters: { minTvl } },
        output: { format: 'pdf' },
        tags: ['defi', 'dex', 'report'],
    }),

    priceMonitoring: (token: string, threshold: number): TaskSchema => ({
        type: 'monitoring',
        objective: `Monitor ${token} price and alert when change exceeds ${threshold}%`,
        input: { filters: { token, threshold } },
        output: { format: 'json' },
        tags: ['monitoring', 'price', 'alerts'],
    }),

    contentGeneration: (topic: string): TaskSchema => ({
        type: 'content_generation',
        objective: `Generate analysis article about ${topic}`,
        output: { format: 'text' },
        tags: ['content', 'writing'],
    }),
};
