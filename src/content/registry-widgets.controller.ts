import type { KodeksRegistryMap } from '../shared/types';
import { StorageService } from '../shared/storage';
import { AmoApiService } from '../shared/amo-api.service';
import { KodeksStorageService } from '../shared/kodeks-storage.service';
import { DiagnosticsService } from '../shared/diagnostics';
import { clearKodeksWidget, renderKodeksWidgetForInn } from './kodeks-widget';
import { clearNostroyWidget, renderNostroyWidgetForInn } from './nostroy-widget';
import { clearNoprizWidget, renderNoprizWidgetForInn } from './nopriz-widget';
import { clearFsaWidget, renderFsaWidgetForInn } from './fsa-widget';

export class RegistryWidgetsController {
    private storage = new StorageService();
    private amoApi = new AmoApiService();
    private kodeksStorage = new KodeksStorageService();

    constructor(private diag: DiagnosticsService) {}

    clearAll(): void {
        clearKodeksWidget();
        clearNostroyWidget();
        clearNoprizWidget();
        clearFsaWidget();
    }

    async updateForLead(leadId: string): Promise<void> {
        try {
            let client = await this.storage.getClientByLeadId(leadId);
            if (!client?.originalCompanyINN) {
                const fetched = await this.amoApi.fetchSingleDeal(leadId);
                if (fetched) client = fetched;
            }

            const currentUrlLeadId = location.href.match(/\/leads\/detail\/(\d+)/)?.[1];
            if (currentUrlLeadId && currentUrlLeadId !== leadId) return;

            const inn = client?.originalCompanyINN;
            const registry = await this.kodeksStorage.getRegistry();
            renderKodeksWidgetForInn(inn, registry);

            await Promise.all([
                renderNostroyWidgetForInn(inn),
                renderNoprizWidgetForInn(inn),
                renderFsaWidgetForInn(inn)
            ]);
        } catch (e) {
            this.diag.warn('Registry widgets update failed', { leadId, error: e });
        }
    }

    async refreshKodeksForActiveLead(nextRegistry: KodeksRegistryMap): Promise<void> {
        const currentLeadId = location.href.match(/\/leads\/detail\/(\d+)/)?.[1];
        if (!currentLeadId) return;

        const client = await this.storage.getClientByLeadId(currentLeadId);
        if (client?.originalCompanyINN) {
            renderKodeksWidgetForInn(client.originalCompanyINN, nextRegistry);
        }
    }
}
