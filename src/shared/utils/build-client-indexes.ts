import type { Client } from '../types';

export interface ClientIndexes {
    byLeadId: Map<string, Client>;
    byCompany: Map<string, Client[]>;
}

export function getCompanyGroupKey(client: Client): string | null {
    if (client.originalCompanyINN) {
        return `inn_${client.originalCompanyINN.trim()}`;
    }
    if (client.originalCompanyName) {
        return `orig_${client.originalCompanyName.toLowerCase().trim()}`;
    }
    if (client.parserCompanyName) {
        return `name_${client.parserCompanyName.toLowerCase().trim()}`;
    }
    return null;
}

export function buildClientIndexes(clients: Client[]): ClientIndexes {
    const byLeadId = new Map<string, Client>();
    const byCompany = new Map<string, Client[]>();

    for (const client of clients) {
        if (client.leadId) {
            byLeadId.set(client.leadId, client);
        }

        const companyKey = getCompanyGroupKey(client);
        if (companyKey) {
            const existing = byCompany.get(companyKey) || [];
            existing.push(client);
            byCompany.set(companyKey, existing);
        }
    }

    return { byLeadId, byCompany };
}
