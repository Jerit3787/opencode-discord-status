// OpenCode Desktop window half for the Discord Presence settings plugin.

const plugin = require("@opencode/plugin");
const { createSettingsState } = require("./state");
const { createSettingsPage } = require("./settings-page");

module.exports = plugin.defineWindow((ctx) => {
    const Layout = ctx.GetService("Layout");
    const changed = ctx.CreateSignal();
    const state = createSettingsState(ctx, changed);
    const page = createSettingsPage(ctx, state, changed);

    ctx.AddSettingsPage({
        id: "opencode-discord-status",
        title: "Discord Presence",
        description: "Choose what your OpenCode session shows on Discord.",
        icon: "status",
        entries: [
            {
                id: "presence",
                title: "Discord Presence",
                description: "Choose what your OpenCode session shows on Discord",
                keywords: "discord rich presence status private elapsed opencode",
            },
        ],
        render: (v) => v.Memo("opencode-discord-status-page", changed.Version(), () => page.render()),
        renderActions: (v) =>
            v.Memo("opencode-discord-status-actions", changed.Version(), () => page.renderActions()),
    });

    ctx.AddCommand({
        id: "open-settings",
        title: "OpenCode Discord presence settings",
        description: "Control the Discord Rich Presence shown for OpenCode",
        group: "View",
        run: () => {
            Layout.OpenSettings("opencode-discord-status");
        },
    });
});
