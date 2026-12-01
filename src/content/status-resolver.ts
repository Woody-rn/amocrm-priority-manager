import type { Client, ClientStatus } from '../shared/types';
import type { PageType } from '../shared/constants';
import type { ClientIndexes } from '../shared/utils/build-client-indexes';

// ====STATUS RESOLVER=========================================

/**
 * Определяет статус клиента для подсветки.
 */
export class StatusResolver {
    constructor(
        private indexes: ClientIndexes,
        private pageType: PageType
    ) {}

    /**
     * Определяет статус для клиента.
     */
    resolve(leadId: string | null): ClientStatus {
        if (leadId) {
            const byLeadId = this.indexes.byLeadId.get(leadId);
            if (byLeadId) return byLeadId.status;
        }

        return this.pageType === 'todo' ? 'new' : 'wild';
    }

    /**
     * Возвращает объект клиента по leadId.
     */
    getClient(leadId: string | null): Client | null {
        if (!leadId) return null;
        return this.indexes.byLeadId.get(leadId) || null;
    }

    /**
     * Возвращает количество других сделок у этой же компании,
     * но с другим продуктом (воронкой).
     */
    getOtherDealsCount(client: Client, currentFunnel: string | null): number {
        if (!client) return 0;

        let companyKey: string | null = null;
        if (client.originalCompanyINN) {
            companyKey = `inn_${client.originalCompanyINN}`;
        } else if (client.originalCompanyName) {
            companyKey = `orig_${client.originalCompanyName.toLowerCase().trim()}`;
        } else if (client.parserCompanyName) {
            companyKey = `name_${client.parserCompanyName.toLowerCase().trim()}`;
        }


        if (!companyKey) return 0;

        const deals = this.indexes.byCompany.get(companyKey);
        if (!deals) return 0;

        const currentProduct = this.extractProduct(currentFunnel);

        return deals.filter(deal => {
            const dealProduct = this.extractProduct(deal.directionAndFunnel);
            return dealProduct !== currentProduct;
        }).length;
    }

    /**
     * Извлекает название продукта из строки воронки.
     */
    private extractProduct(funnel: string | null): string {
        if (!funnel) return 'unknown';
        return funnel.split(':')[0].trim().toLowerCase();
    }
}