import {
    OPEN_REGION_MODS_ACTION,
    isRegionContextPayload,
    regionActionEventValue,
} from "./anchors/region-context";
import { ensureUiLimits, recordLimitDrop } from "./limits";

/** @summary Event writer shared by controls mounted from the same patch generation. */
export type PatchEventWriter = (host: any, patchId: string, action: string, targetId?: string | null, value?: string | null) => void;

/**
 * @summary Resolve one event value: `open_region_mods` always carries region identity, while every
 * other action keeps the exact value its emitter supplied.
 */
function resolveEventValue(host: any, action: string, value: string | null | undefined): string | null {
    const explicit = value === undefined || value === null ? null : String(value);
    if (action !== OPEN_REGION_MODS_ACTION) {
        return explicit;
    }
    if (explicit !== null && isRegionContextPayload(explicit)) {
        return explicit;
    }
    return regionActionEventValue(host, action);
}

/**
 * @summary Keep the mounting generation on delayed callbacks, including callbacks after
 * reconciliation. This is the single event writer, so it also owns region-context payload
 * selection for every emitter that can raise a `mods-ui` action.
 */
export function eventsForGeneration(ownerGeneration: number): PatchEventWriter {
    return function (host, patchId, action, targetId, value) {
        if (!action) { return; }
        host.events = host.events || [];
        const limits = ensureUiLimits(host).events;
        if (host.events.length >= limits.queue) {
            recordLimitDrop(host, "eventQueueDropped");
            return;
        }
        const actionName = String(action);
        host.events.push({
            patchId: String(patchId),
            ownerGeneration: ownerGeneration,
            action: actionName,
            targetId: targetId ? String(targetId) : null,
            value: resolveEventValue(host, actionName, value),
        });
        if (typeof window !== "undefined" && typeof (window as any).__simoderNotifyEvent === "function") {
            (window as any).__simoderNotifyEvent();
        }
    };
}
