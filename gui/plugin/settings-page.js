// Settings > Discord Presence page, built from native @opencode/ui nodes and
// semantic tokens.

const pageUi = require("@opencode/ui");
const previewLogic = require("./preview");

const DEFAULT_CONFIG = previewLogic.DEFAULT_CONFIG;

function formatRelative(value, now) {
    if (!value) return "—";
    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp)) return "unknown";

    const delta = Math.max(0, now - timestamp);
    if (delta < 1_000) return "just now";
    if (delta < 60_000) return `${Math.floor(delta / 1_000)}s ago`;
    if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`;
    return `${Math.floor(delta / 3_600_000)}h ago`;
}

function noticeRow(key, children, tone) {
    if (tone === "danger") {
        return pageUi.row(
            {
                key,
                w: "full",
                gap: 8,
                align: "center",
                wrap: true,
                px: 12,
                py: 10,
                radius: 8,
                fill: "status-danger-bg",
            },
            children
        );
    }
    if (tone === "warning") {
        return pageUi.row(
            {
                key,
                w: "full",
                px: 12,
                py: 10,
                radius: 8,
                fill: "status-warning-bg",
            },
            children
        );
    }
    return pageUi.row(
        {
            key,
            w: "full",
            px: 12,
            py: 10,
            radius: 8,
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 0.5,
        },
        children
    );
}

function metaCell(key, label, value) {
    return pageUi.col({ key, gap: 2, grow: 1, shrink: true, minW: 0 }, [
        pageUi.text(label, {
            key: `${key}-label`,
            size: 10,
            weight: "medium",
            lineHeight: 14,
            color: "text-weaker",
            noWrap: true,
        }),
        pageUi.text(value, {
            key: `${key}-value`,
            size: 12,
            weight: "regular",
            lineHeight: 16,
            color: "text-base",
            truncate: true,
            shrink: true,
            minW: 0,
        }),
    ]);
}

function metaRow(key, left, right) {
    return pageUi.row({ key, w: "full", gap: 20, align: "start" }, [left, right]);
}

function createSettingsPage(ctx, state, changed) {
    const System = ctx.GetService("System");
    let copied = false;
    let copyHandle = null;
    let disposed = false;

    function cancelCopyTimer() {
        if (copyHandle == null) return;
        try {
            task.cancel(copyHandle);
        } catch {
            // Already finished or currently running.
        }
        copyHandle = null;
    }

    ctx.Disposing.Connect(() => {
        disposed = true;
        cancelCopyTimer();
    });

    function notify() {
        if (!disposed) changed.Fire();
    }

    function copyPath() {
        const snapshot = state.snapshot();
        const path = snapshot ? snapshot.configPath : undefined;
        if (!path) return;
        try {
            System.CopyText(path);
            copied = true;
            notify();
            cancelCopyTimer();
            copyHandle = task.delay(1.5, () => {
                copyHandle = null;
                copied = false;
                notify();
            });
        } catch {
            // The path stays visible if the clipboard is unavailable.
        }
    }

    function revealPath() {
        const snapshot = state.snapshot();
        const path = snapshot ? snapshot.configPath : undefined;
        if (!path) return;
        try {
            System.Reveal(path);
        } catch {
            // Ignore a missing file manager or path.
        }
    }

    function toggleRow(id, key, title, description, checked, disabled, onChange) {
        return pageUi.settingsRow(
            { key, id, title, description },
            pageUi.switch({
                key: `${key}-switch`,
                label: title,
                checked,
                disabled,
                onChange: (event) => {
                    onChange(event.checked === true);
                },
            })
        );
    }

    function render() {
        const now = System.Now();
        const snapshot = state.snapshot();
        const config = snapshot ? snapshot.config : DEFAULT_CONFIG;
        const currentStatus = snapshot ? snapshot.status : undefined;
        const stale = previewLogic.isStatusStale(currentStatus, now);
        const running = currentStatus !== undefined && !stale;
        const preview = previewLogic.buildPreview(config, currentStatus, now);
        const controlsDisabled = snapshot === undefined || state.saving();
        const path = snapshot ? snapshot.configPath : undefined;

        const connected =
            running && config.enabled && currentStatus !== undefined && currentStatus.discordConnected === true;

        const dotColor = !running ? "text-weaker" : connected ? "status-success" : "status-warning";

        let headline;
        if (!running) {
            headline = currentStatus ? "Daemon not reporting" : "Daemon not running";
        } else if (!config.enabled) {
            headline = "Presence disabled";
        } else if (!currentStatus.discordConnected) {
            headline = "Discord unavailable";
        } else {
            headline = "Discord connected";
        }

        let statusDetail;
        if (!running) {
            statusDetail = currentStatus
                ? "The status file is stale. Settings stay editable."
                : "Settings stay editable; changes apply when the daemon starts.";
        } else if (!config.enabled) {
            statusDetail = "The daemon is running and Discord activity has been cleared.";
        } else if (!currentStatus.discordConnected) {
            statusDetail = "The daemon is retrying the Discord connection.";
        } else {
            statusDetail = currentStatus.busy ? "Showing the busy session." : "Showing the idle card.";
        }

        let projectValue = "—";
        if (currentStatus) {
            if (config.privateMode || !config.showProject) projectValue = "Hidden";
            else projectValue = currentStatus.project || "—";
        }

        const set = (patch) => {
            void state.update(patch);
        };

        const sections = [];

        if (state.error()) {
            sections.push(
                noticeRow(
                    "ods-error-notice",
                    [
                        pageUi.text(state.error(), {
                            key: "ods-error-text",
                            size: 13,
                            weight: "regular",
                            lineHeight: 20,
                            color: "status-danger-strong",
                            role: "alert",
                            wrap: true,
                            grow: 1,
                            shrink: true,
                            minW: 0,
                        }),
                        pageUi.button({
                            key: "ods-error-retry",
                            text: "Retry",
                            variant: "ghost",
                            size: "small",
                            onPress: () => {
                                void state.refresh();
                            },
                        }),
                    ],
                    "danger"
                )
            );
        }

        if (snapshot && snapshot.configError) {
            sections.push(
                noticeRow(
                    "ods-config-error-notice",
                    [
                        pageUi.text(
                            `Config file needs attention: ${snapshot.configError}. Toggle any setting to rewrite it with valid values.`,
                            {
                                key: "ods-config-error-text",
                                size: 13,
                                weight: "regular",
                                lineHeight: 20,
                                color: "status-warning",
                                wrap: true,
                            }
                        ),
                    ],
                    "warning"
                )
            );
        }

        if (snapshot === undefined) {
            sections.push(
                noticeRow(
                    "ods-unavailable-notice",
                    [
                        pageUi.text(
                            state.loading()
                                ? "Loading Discord presence settings…"
                                : "Settings are unavailable. This page needs OpenCode Desktop.",
                            {
                                key: "ods-unavailable-text",
                                size: 13,
                                weight: "regular",
                                lineHeight: 20,
                                color: "text-muted",
                                wrap: true,
                            }
                        ),
                    ],
                    "neutral"
                )
            );
        }

        let badgeText;
        /** @type {"neutral" | "warning" | "subtle" | "success"} */
        let badgeVariant;
        let badgeIcon;
        if (!running) {
            if (currentStatus) {
                badgeText = "Stale";
                badgeVariant = "warning";
                badgeIcon = "clock";
            } else {
                badgeText = "Offline";
                badgeVariant = "neutral";
            }
        } else if (!config.enabled) {
            badgeText = "Disabled";
            badgeVariant = "subtle";
        } else if (!currentStatus.discordConnected) {
            badgeText = "Reconnecting";
            badgeVariant = "warning";
            badgeIcon = "clock";
        } else {
            badgeText = "Connected";
            badgeVariant = "success";
            badgeIcon = "check";
        }

        const statusCopy = [
            pageUi.row(
                { key: "ods-status-heading", w: "full", gap: 8, align: "center", wrap: true },
                [
                    pageUi.text(headline, {
                        key: "ods-status-headline",
                        size: 14,
                        weight: "medium",
                        lineHeight: 20,
                        color: "text-strong",
                    }),
                    pageUi.badge({
                        key: "ods-status-badge",
                        text: badgeText,
                        variant: badgeVariant,
                        ...(badgeIcon ? { icon: badgeIcon } : {}),
                    }),
                ]
            ),
            pageUi.text(statusDetail, {
                key: "ods-status-detail",
                size: 12,
                weight: "regular",
                lineHeight: 16,
                color: "text-muted",
                wrap: true,
            }),
        ];

        if (running && currentStatus) {
            statusCopy.push(
                pageUi.col({ key: "ods-status-grid", w: "full", gap: 10, mt: 8 }, [
                    metaRow(
                        "ods-meta-row-1",
                        metaCell("ods-meta-project", "Project", projectValue),
                        metaCell("ods-meta-model", "Model", currentStatus.model || "—")
                    ),
                    metaRow(
                        "ods-meta-row-2",
                        metaCell("ods-meta-tokens", "Tokens", previewLogic.formatTokens(currentStatus.tokens ?? 0)),
                        metaCell("ods-meta-cost", "Cost", previewLogic.formatCost(currentStatus.costUSD ?? 0))
                    ),
                    metaRow(
                        "ods-meta-row-3",
                        metaCell("ods-meta-source", "Source", currentStatus.source || "—"),
                        metaCell("ods-meta-updated", "Last update", formatRelative(currentStatus.updatedAt, now))
                    ),
                    metaRow(
                        "ods-meta-row-4",
                        metaCell("ods-meta-daemon", "Daemon", currentStatus.daemonVersion || "—"),
                        metaCell("ods-meta-session", "Session", currentStatus.busy ? "Working" : "Idle")
                    ),
                ])
            );
        }

        sections.push(
            pageUi.row(
                {
                    key: "ods-status-card",
                    w: "full",
                    gap: 12,
                    align: "start",
                    pad: 16,
                    radius: 8,
                    fill: "surface-1",
                    border: "border-weak",
                    borderWidth: 0.5,
                },
                [
                    pageUi.box({ key: "ods-status-dot", w: 8, h: 8, radius: 4, fill: dotColor, mt: 5, shrink: false }),
                    pageUi.col({ key: "ods-status-copy", grow: 1, shrink: true, minW: 0, gap: 4 }, statusCopy),
                ]
            )
        );

        sections.push(
            pageUi.settingsList({ key: "ods-main-settings" }, [
                toggleRow(
                    "presence",
                    "ods-row-enabled",
                    "Enable Discord presence",
                    "Turning this off clears Discord immediately without stopping the daemon.",
                    config.enabled,
                    controlsDisabled,
                    (checked) => set({ enabled: checked })
                ),
                toggleRow(
                    "settings-discord-autostart",
                    "ods-row-autostart",
                    "Start with OpenCode",
                    "Launch the daemon automatically. Turning this off stops the supervised daemon.",
                    config.autostart !== false,
                    controlsDisabled,
                    (checked) => set({ autostart: checked })
                ),
            ])
        );

        if (config.autostart === false) {
            sections.push(
                noticeRow(
                    "ods-autostart-notice",
                    [
                        pageUi.text(
                            "Autostart is off. The daemon will not start with OpenCode; turn this on here to start it now.",
                            {
                                key: "ods-autostart-notice-text",
                                size: 13,
                                weight: "regular",
                                lineHeight: 20,
                                color: "status-warning",
                                wrap: true,
                            }
                        ),
                    ],
                    "warning"
                )
            );
        }

        sections.push(
            pageUi.col({ key: "ods-details-section", w: "full", gap: 8 }, [
                pageUi.col({ key: "ods-details-heading", gap: 2 }, [
                    pageUi.text("Presence details", {
                        key: "ods-details-title",
                        size: 13,
                        weight: "medium",
                        lineHeight: 16,
                        color: "text-chrome",
                    }),
                    pageUi.text("Choose which fields appear on Discord.", {
                        key: "ods-details-desc",
                        size: 12,
                        weight: "regular",
                        lineHeight: 16,
                        color: "text-muted",
                        wrap: true,
                    }),
                ]),
                pageUi.settingsList({ key: "ods-details-settings" }, [
                    toggleRow(
                        "settings-discord-project",
                        "ods-row-show-project",
                        "Project name",
                        "Show the project on the details line.",
                        config.showProject,
                        controlsDisabled,
                        (checked) => set({ showProject: checked })
                    ),
                    toggleRow(
                        "settings-discord-model",
                        "ods-row-show-model",
                        "Model",
                        "Show the model on the state line while working.",
                        config.showModel,
                        controlsDisabled,
                        (checked) => set({ showModel: checked })
                    ),
                    toggleRow(
                        "settings-discord-tokens",
                        "ods-row-show-tokens",
                        "Token count",
                        "Show input plus output tokens.",
                        config.showTokens,
                        controlsDisabled,
                        (checked) => set({ showTokens: checked })
                    ),
                    toggleRow(
                        "settings-discord-cost",
                        "ods-row-show-cost",
                        "Estimated cost",
                        "Show the session's estimated cost.",
                        config.showCost,
                        controlsDisabled,
                        (checked) => set({ showCost: checked })
                    ),
                    toggleRow(
                        "settings-discord-elapsed",
                        "ods-row-show-elapsed",
                        "Elapsed time",
                        "Show the Discord elapsed timer while working.",
                        config.showElapsed,
                        controlsDisabled,
                        (checked) => set({ showElapsed: checked })
                    ),
                    toggleRow(
                        "settings-discord-private-mode",
                        "ods-row-private-mode",
                        "Private mode",
                        "Replace the project with “a session” and hide it from the idle state line.",
                        config.privateMode,
                        controlsDisabled,
                        (checked) => set({ privateMode: checked })
                    ),
                ]),
            ])
        );

        const previewHead = [
            pageUi.col({ key: "ods-preview-copy", gap: 2, grow: 1, shrink: true, minW: 0 }, [
                pageUi.text("Live preview", {
                    key: "ods-preview-title",
                    size: 13,
                    weight: "medium",
                    lineHeight: 16,
                    color: "text-chrome",
                }),
                pageUi.text(
                    preview.sample
                        ? "Sample session. Start the daemon to see live activity."
                        : "Built from the daemon's latest status.",
                    {
                        key: "ods-preview-desc",
                        size: 12,
                        weight: "regular",
                        lineHeight: 16,
                        color: "text-muted",
                        wrap: true,
                    }
                ),
            ]),
        ];
        if (preview.sample) {
            previewHead.push(
                pageUi.badge({
                    key: "ods-preview-sample-badge",
                    text: "Sample",
                    variant: "subtle",
                    icon: "flask",
                })
            );
        }
        if (!config.enabled) {
            previewHead.push(
                pageUi.badge({
                    key: "ods-preview-off-badge",
                    text: "Presence is off",
                    variant: "warning",
                })
            );
        }

        sections.push(
            pageUi.col(
                {
                    key: "ods-preview-card",
                    w: "full",
                    gap: 12,
                    pad: 16,
                    radius: 8,
                    fill: "surface-1",
                    border: "border-weak",
                    borderWidth: 0.5,
                },
                [
                    pageUi.row({ key: "ods-preview-head", w: "full", gap: 12, align: "start" }, previewHead),
                    pageUi.col(
                        {
                            key: "ods-preview-surface",
                            w: "full",
                            gap: 4,
                            pad: 14,
                            radius: 6,
                            fill: "surface-2",
                            opacity: config.enabled ? 1 : 0.55,
                        },
                        [
                            pageUi.text(preview.details, {
                                key: "ods-preview-details",
                                size: 14,
                                weight: "medium",
                                lineHeight: 20,
                                color: "text-strong",
                                wrap: true,
                            }),
                            pageUi.text(preview.state, {
                                key: "ods-preview-state",
                                size: 13,
                                weight: "regular",
                                lineHeight: 18,
                                color: "text-muted",
                                wrap: true,
                            }),
                            pageUi.text(preview.elapsed ?? "00:00:00", {
                                key: "ods-preview-elapsed",
                                size: 12,
                                weight: "regular",
                                lineHeight: 16,
                                color: "text-weaker",
                                tabular: true,
                                opacity: config.showElapsed ? 1 : 0.4,
                            }),
                        ]
                    ),
                ]
            )
        );

        sections.push(
            pageUi.row({ key: "ods-footer", w: "full", gap: 8, align: "center", wrap: true }, [
                pageUi.text(path || "Config path unavailable", {
                    key: "ods-footer-path",
                    size: 12,
                    weight: "regular",
                    lineHeight: 16,
                    color: "text-muted",
                    mono: true,
                    grow: 1,
                    shrink: true,
                    minW: 0,
                    dir: "ltr",
                    wrap: true,
                }),
                pageUi.button({
                    key: "ods-copy-path",
                    text: copied ? "Copied" : "Copy path",
                    icon: copied ? "check" : "copy",
                    variant: "ghost",
                    size: "small",
                    disabled: path === undefined,
                    onPress: copyPath,
                }),
                pageUi.button({
                    key: "ods-reveal-path",
                    text: "Reveal",
                    icon: "folder",
                    variant: "ghost",
                    size: "small",
                    disabled: snapshot === undefined,
                    onPress: revealPath,
                }),
            ])
        );

        sections.push(
            pageUi.text("Changes apply live to a running daemon. No restart needed.", {
                key: "ods-footer-note",
                size: 12,
                weight: "regular",
                lineHeight: 16,
                color: "text-faint",
                wrap: true,
            })
        );

        return pageUi.col({ key: "ods-page", w: "full", gap: 16 }, sections);
    }

    function renderActions() {
        return pageUi.button({
            key: "ods-refresh",
            text: "Refresh",
            variant: "neutral",
            size: "small",
            loading: state.loading(),
            onPress: () => {
                void state.refresh();
            },
        });
    }

    return { render, renderActions };
}

module.exports = {
    createSettingsPage,
    formatRelative,
};
