// Settings state for the Discord Presence page: loads config/status over the
// server plugin RPC, polls every 3 seconds, and saves optimistic updates.

const POLL_INTERVAL_SECONDS = 3;
const TICK_INTERVAL_SECONDS = 1;
const RPC_ID = "opencode-discord-status-gui";

function errorMessageOf(cause) {
    return cause instanceof Error ? cause.message : String(cause);
}

function firstMessage() {
    for (let index = 0; index < arguments.length; index += 1) {
        const value = arguments[index];
        if (typeof value === "string" && value.trim() !== "") return value;
    }
    return "RPC failed";
}

function rpcFailureMessage(res) {
    const json = res && typeof res === "object" ? res.json : undefined;
    const nestedError = json && typeof json === "object" ? json.error : undefined;
    return firstMessage(
        json && typeof json === "object" ? json.message : undefined,
        nestedError && typeof nestedError === "object" ? nestedError.message : undefined,
        typeof nestedError === "string" ? nestedError : undefined,
        res && typeof res === "object" ? res.text : undefined,
        res && typeof res === "object" ? res.error : undefined,
        "RPC failed"
    );
}

function extractSnapshotOutput(res) {
    const json = res && typeof res === "object" ? res.json : undefined;
    let output;
    if (json && typeof json === "object") {
        if (Object.prototype.hasOwnProperty.call(json, "output")) {
            output = json.output;
        } else if (
            json.data &&
            typeof json.data === "object" &&
            Object.prototype.hasOwnProperty.call(json.data, "output")
        ) {
            output = json.data.output;
        }
    }
    if (
        !output ||
        typeof output !== "object" ||
        Array.isArray(output) ||
        !output.config ||
        typeof output.config !== "object" ||
        typeof output.configPath !== "string"
    ) {
        throw new Error("Discord presence settings RPC returned an invalid snapshot");
    }
    return output;
}

function cancelHandle(handle) {
    if (handle == null) return;
    try {
        task.cancel(handle);
    } catch {
        // Already finished or currently running.
    }
}

/**
 * Creates the settings state backed by the server plugin RPC. Call
 * `refresh()` / `update(patch)` from UI handlers; state changes fire `changed`.
 */
function createSettingsState(ctx, changed) {
    const Server = ctx.GetService("Server");
    const cache = {
        snapshot: undefined,
        loading: true,
        saving: false,
        error: undefined,
    };
    let generation = 0;
    let disposed = false;
    let pollHandle = null;
    let tickHandle = null;

    function notify() {
        if (!disposed) changed.Fire();
    }

    async function call(method, input) {
        const res = await Server.RpcAsync(RPC_ID, method, input);
        if (!res || !res.ok) throw new Error(rpcFailureMessage(res));
        return extractSnapshotOutput(res);
    }

    async function load(manual) {
        if (disposed || cache.saving) return;
        const id = ++generation;
        if (manual) {
            cache.loading = true;
            notify();
        }
        try {
            const next = await call("get", {});
            if (id !== generation || disposed) return;
            cache.snapshot = next;
            cache.error = undefined;
        } catch (cause) {
            if (id !== generation || disposed) return;
            cache.error = errorMessageOf(cause);
        } finally {
            if (id === generation && !disposed) {
                cache.loading = false;
                notify();
            }
        }
    }

    async function update(patch) {
        const current = cache.snapshot;
        if (!current || disposed) return;

        const id = ++generation;
        const config = { ...current.config, ...patch };
        cache.snapshot = { ...current, config };
        cache.saving = true;
        cache.error = undefined;
        notify();

        try {
            const next = await call("update", config);
            if (id !== generation || disposed) return;
            cache.snapshot = next;
        } catch (cause) {
            if (id !== generation || disposed) return;
            cache.snapshot = current;
            cache.error = errorMessageOf(cause);
        } finally {
            if (id === generation && !disposed) {
                cache.saving = false;
                notify();
            }
        }
    }

    function refresh() {
        return load(true);
    }

    ctx.Disposing.Connect(() => {
        disposed = true;
        generation += 1;
        cancelHandle(pollHandle);
        cancelHandle(tickHandle);
        pollHandle = null;
        tickHandle = null;
    });

    task.spawn(() => load(false));

    pollHandle = task.spawn(async () => {
        while (!disposed) {
            await task.wait(POLL_INTERVAL_SECONDS);
            if (disposed) return;
            await load(false);
        }
    });

    tickHandle = task.spawn(async () => {
        while (!disposed) {
            await task.wait(TICK_INTERVAL_SECONDS);
            if (disposed) return;
            notify();
        }
    });

    return {
        snapshot: () => cache.snapshot,
        loading: () => cache.loading,
        saving: () => cache.saving,
        error: () => cache.error,
        refresh,
        update,
    };
}

module.exports = {
    createSettingsState,
    rpcFailureMessage,
    extractSnapshotOutput,
};
