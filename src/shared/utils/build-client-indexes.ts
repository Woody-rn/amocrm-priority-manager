import type { Client } from '../types';

// ====CLIENT INDEXES=========================================

export interface ClientIndexes {
    byLeadId: Map<string, Client>;
    byCompany: Map<string, Client[]>;
}

export function buildClientIndexes(clients: Client[]): ClientIndexes {
    const byLeadId = new Map<string, Client>();
    const byCompany = new Map<string, Client[]>();

    for (const client of clients) {
        if (client.leadId) {
            byLeadId.set(client.leadId, client);
        }

        let companyKey: string | null = null;
        if (client.originalCompanyINN) {
            companyKey = `inn_${client.originalCompanyINN}`;
        } else if (client.originalCompanyName) {
            companyKey = `orig_${client.originalCompanyName.toLowerCase().trim()}`;
        } else if (client.parserCompanyName) {
            companyKey = `name_${client.parserCompanyName.toLowerCase().trim()}`;
        }


        if (companyKey) {
            const existing = byCompany.get(companyKey) || [];
            existing.push(client);
            byCompany.set(companyKey, existing);
        }
    }

    return { byLeadId, byCompany };
}