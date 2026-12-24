--[[ @summary Gallery component pages for native SimCity text & action buttons (Standard, Confirm, Danger, Play). ]]

local PAGES = {
    {
        id = "standard_button",
        origin = "vanilla",
        path = { "Vanilla (scrui)", "Buttons" },
        title = "StandardButton",
        summary = "Primary neutral GlassBox action button deserialized from SimCity's standard HUD button control (`cButton`). Supports uniform height scaling, native `NotificationIndicator` child badges, and layout anchoring.",
        sourceRef = "0x17A4BA99#241725112",
        props = {
            { name = "label", type = "string", default = "nil", required = false, description = "Button caption rendered inside the native `cText` label child." },
            { name = "action", type = "string", default = "nil", required = false, description = "Action identifier dispatched to the Luau / JS event handler on click." },
            { name = "appearance", type = "{ height?: number, sizing?: 'uniform' }", default = "nil", required = false, description = "Uniform proportional scaling (`1..128` px) preserving 9-slice border geometry." },
            { name = "anchor", type = "{ target: number, placement: 'after', gap: number, align: 'center' }", default = "nil", required = false, description = "Anchors the button relative to an existing native `controlID` in the host view." },
            { name = "badge", type = "string", default = "nil", required = false, description = "Optional counter badge rendered via `NotificationIndicator`." },
            { name = "disabled", type = "boolean", default = "false", required = false, description = "Applies native `kStateDisabled` (`cButtonDisabled`) and suppresses activation/audio." },
        },
        playground = {
            initialState = {
                label = "Apply Changes",
                height = 32,
                badge = "",
                disabled = false,
            },
            controls = {
                { key = "label", label = "Label", kind = "input" },
                { key = "height", label = "Height (px)", kind = "slider", min = 20, max = 56, step = 2 },
                { key = "badge", label = "Badge Counter", kind = "input", placeholder = "e.g. 3" },
                { key = "disabled", label = "Disabled", kind = "checkbox" },
            },
            render = function(s, kit)
                return kit.StandardButton({
                    id = "pg_standard_btn",
                    label = s.label,
                    badge = (type(s.badge) == "string" and #s.badge > 0) and s.badge or nil,
                    appearance = { height = tonumber(s.height) or 32, sizing = "uniform" },
                    disabled = s.disabled == true,
                    action = "demo_standard_click",
                })
            end,
        },
        examples = {
            {
                id = "uniform_scaling",
                title = "Uniform Height Scaling",
                description = "Scales the genuine `0x17A4BA99#241725112` control across compact toolbar (`24px`), default (`32px`), and prominent (`42px`) heights.",
                codeLuau = [[local UiKit = api.ui.kit

local row = UiKit.Row({
    UiKit.StandardButton({ id = "btn_sm", label = "Compact (24px)", appearance = { height = 24, sizing = "uniform" }, action = "click_sm" }),
    UiKit.StandardButton({ id = "btn_md", label = "Default (32px)", appearance = { height = 32, sizing = "uniform" }, action = "click_md" }),
    UiKit.StandardButton({ id = "btn_lg", label = "Large (42px)", appearance = { height = 42, sizing = "uniform" }, action = "click_lg" }),
})]],
                codeTsx = [[import { Row, StandardButton } from "simoder-base/ui/jsx-runtime";

export function ScaledButtons() {
    return (
        <Row>
            <StandardButton id="btn_sm" label="Compact (24px)" appearance={{ height: 24, sizing: "uniform" }} onClick={() => {}} />
            <StandardButton id="btn_md" label="Default (32px)" appearance={{ height: 32, sizing: "uniform" }} onClick={() => {}} />
            <StandardButton id="btn_lg" label="Large (42px)" appearance={{ height: 42, sizing: "uniform" }} onClick={() => {}} />
        </Row>
    );
}]],
                codeJsx = [[import { Row, StandardButton } from "simoder-base/ui/jsx-runtime";

export function ScaledButtons() {
    return (
        <Row>
            <StandardButton id="btn_sm" label="Compact (24px)" appearance={{ height: 24, sizing: "uniform" }} onClick={() => {}} />
            <StandardButton id="btn_md" label="Default (32px)" appearance={{ height: 32, sizing: "uniform" }} onClick={() => {}} />
            <StandardButton id="btn_lg" label="Large (42px)" appearance={{ height: 42, sizing: "uniform" }} onClick={() => {}} />
        </Row>
    );
}]],
                render = function(kit)
                    return kit.Row({
                        kit.StandardButton({ id = "ex_std_24", label = "Compact (24px)", appearance = { height = 24, sizing = "uniform" }, action = "ex_std_24" }),
                        kit.StandardButton({ id = "ex_std_32", label = "Default (32px)", appearance = { height = 32, sizing = "uniform" }, action = "ex_std_32" }),
                        kit.StandardButton({ id = "ex_std_42", label = "Large (42px)", appearance = { height = 42, sizing = "uniform" }, action = "ex_std_42" }),
                    })
                end,
            },
            {
                id = "with_indicator",
                title = "With NotificationIndicator",
                description = "Composes a native `NotificationIndicator` child counter badge directly inside `StandardButton`.",
                codeLuau = [[local UiKit = api.ui.kit

local modsBtn = UiKit.StandardButton({
    id = "btn_mods_updates",
    label = "Mods",
    action = "open_mods",
    children = {
        UiKit.NotificationIndicator({ count = 4 }),
    },
})]],
                codeTsx = [[import { NotificationIndicator, StandardButton } from "simoder-base/ui/jsx-runtime";

export function ModsUpdatesButton({ count }: { count: number }) {
    return (
        <StandardButton id="btn_mods_updates" label="Mods" onClick={() => {}}>
            <NotificationIndicator count={count} />
        </StandardButton>
    );
}]],
                codeJsx = [[import { NotificationIndicator, StandardButton } from "simoder-base/ui/jsx-runtime";

export function ModsUpdatesButton({ count }) {
    return (
        <StandardButton id="btn_mods_updates" label="Mods" onClick={() => {}}>
            <NotificationIndicator count={count} />
        </StandardButton>
    );
}]],
                render = function(kit)
                    return kit.Row({
                        kit.StandardButton({
                            id = "ex_std_notif",
                            label = "Mods",
                            action = "ex_open_mods",
                            children = { kit.NotificationIndicator({ count = 4 }) },
                        }),
                    })
                end,
            },
            {
                id = "control_anchoring",
                title = "Control Anchoring",
                description = "Positions a button relative to an existing SimCity native `controlID` (such as Launcher `ViewUpdates` `242330041`) without hardcoding pixel offsets.",
                codeLuau = [[local UiKit = api.ui.kit

local launcherBtn = UiKit.StandardButton({
    id = "launcher_mods_btn",
    label = "MODS",
    appearance = { height = 24, sizing = "uniform" },
    anchor = {
        target = UiKit.GameUi.Launcher.ViewUpdates,
        placement = "after",
        gap = 8,
        align = "center",
    },
    action = "open_mods",
})]],
                codeTsx = [[import { GameUi, StandardButton } from "simoder-base/ui/jsx-runtime";

export function LauncherModsButton() {
    return (
        <StandardButton
            id="launcher_mods_btn"
            label="MODS"
            appearance={{ height: 24, sizing: "uniform" }}
            anchor={{ target: GameUi.Launcher.ViewUpdates, placement: "after", gap: 8, align: "center" }}
            onClick={() => {}}
        />
    );
}]],
                codeJsx = [[import { GameUi, StandardButton } from "simoder-base/ui/jsx-runtime";

export function LauncherModsButton() {
    return (
        <StandardButton
            id="launcher_mods_btn"
            label="MODS"
            appearance={{ height: 24, sizing: "uniform" }}
            anchor={{ target: GameUi.Launcher.ViewUpdates, placement: "after", gap: 8, align: "center" }}
            onClick={() => {}}
        />
    );
}]],
                render = function(kit)
                    return kit.Row({
                        kit.StandardButton({ id = "ex_anchor_ref", label = "VIEW UPDATES", appearance = { height = 24, sizing = "uniform" }, action = "ex_view_updates" }),
                        kit.StandardButton({ id = "ex_anchor_mods", label = "MODS", appearance = { height = 24, sizing = "uniform" }, action = "ex_open_mods" }),
                    })
                end,
            },
        },
    },
    {
        id = "confirm_button",
        origin = "vanilla",
        path = { "Vanilla (scrui)", "Buttons" },
        title = "ConfirmButton",
        summary = "Affirmative green/blue FrontEnd & Dialog confirmation button (`0x0BDF6A39#250014816`) styled with SimCity's `LeaderboardButton_UC` typography.",
        sourceRef = "0x0BDF6A39#250014816",
        props = {
            { name = "label", type = "string", default = "nil", required = false, description = "Affirmative action label (rendered uppercase via native `LeaderboardButton_UC` style)." },
            { name = "action", type = "string", default = "nil", required = false, description = "Action identifier emitted when activated." },
            { name = "copyText", type = "string", default = "nil", required = false, description = "Optional text copied directly to the host system clipboard upon click." },
            { name = "appearance", type = "{ height?: number, sizing?: 'uniform' }", default = "nil", required = false, description = "Uniform control scaling (`1..128` px)." },
            { name = "disabled", type = "boolean", default = "false", required = false, description = "Switches the `cButton` state machine to disabled." },
        },
        playground = {
            initialState = {
                label = "Approve & Enable",
                height = 34,
                disabled = false,
            },
            controls = {
                { key = "label", label = "Label", kind = "input" },
                { key = "height", label = "Height (px)", kind = "slider", min = 22, max = 56, step = 2 },
                { key = "disabled", label = "Disabled", kind = "checkbox" },
            },
            render = function(s, kit)
                return kit.ConfirmButton({
                    id = "pg_confirm_btn",
                    label = s.label,
                    appearance = { height = tonumber(s.height) or 34, sizing = "uniform" },
                    disabled = s.disabled == true,
                    action = "demo_confirm_click",
                })
            end,
        },
        examples = {
            {
                id = "dialog_primary",
                title = "Dialog Primary Action",
                description = "Standard modal footer pairing a secondary `StandardButton` with a primary `ConfirmButton`.",
                codeLuau = [[local UiKit = api.ui.kit

local footer = UiKit.Row({
    UiKit.StandardButton({ id = "btn_cancel", label = "Cancel", action = "cancel_dialog" }),
    UiKit.ConfirmButton({ id = "btn_confirm", label = "Confirm & Load", action = "confirm_dialog" }),
})]],
                codeTsx = [[import { ConfirmButton, Row, StandardButton } from "simoder-base/ui/jsx-runtime";

export function DialogFooter({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
    return (
        <Row>
            <StandardButton id="btn_cancel" label="Cancel" onClick={onCancel} />
            <ConfirmButton id="btn_confirm" label="Confirm & Load" onClick={onConfirm} />
        </Row>
    );
}]],
                codeJsx = [[import { ConfirmButton, Row, StandardButton } from "simoder-base/ui/jsx-runtime";

export function DialogFooter({ onCancel, onConfirm }) {
    return (
        <Row>
            <StandardButton id="btn_cancel" label="Cancel" onClick={onCancel} />
            <ConfirmButton id="btn_confirm" label="Confirm & Load" onClick={onConfirm} />
        </Row>
    );
}]],
                render = function(kit)
                    return kit.Row({
                        kit.StandardButton({ id = "ex_conf_cancel", label = "Cancel", action = "ex_cancel" }),
                        kit.ConfirmButton({ id = "ex_conf_ok", label = "Confirm & Load", action = "ex_confirm" }),
                    })
                end,
            },
            {
                id = "disabled_confirm",
                title = "Disabled Confirmation",
                description = "Renders the genuine 4th-state disabled texture while form prerequisites are incomplete.",
                codeLuau = [[local UiKit = api.ui.kit

local btn = UiKit.ConfirmButton({
    id = "btn_save_pending",
    label = "Save Region",
    disabled = true,
})]],
                codeTsx = [[import { ConfirmButton } from "simoder-base/ui/jsx-runtime";

export const DisabledSave = () => <ConfirmButton id="btn_save_pending" label="Save Region" disabled />;]],
                codeJsx = [[import { ConfirmButton } from "simoder-base/ui/jsx-runtime";

export const DisabledSave = () => <ConfirmButton id="btn_save_pending" label="Save Region" disabled />;]],
                render = function(kit)
                    return kit.ConfirmButton({ id = "ex_conf_disabled", label = "Save Region", disabled = true })
                end,
            },
        },
    },
    {
        id = "danger_button",
        origin = "vanilla",
        path = { "Vanilla (scrui)", "Buttons" },
        title = "DangerButton",
        summary = "Destructive red confirmation button (`0x0BDF6A39#250014817`) used by SimCity for city abandonment, revocation, and irreversible actions.",
        sourceRef = "0x0BDF6A39#250014817",
        props = {
            { name = "label", type = "string", default = "nil", required = false, description = "Destructive action label." },
            { name = "action", type = "string", default = "nil", required = false, description = "Action identifier emitted on click." },
            { name = "appearance", type = "{ height?: number, sizing?: 'uniform' }", default = "nil", required = false, description = "Uniform height scaling (`1..128` px)." },
            { name = "style", type = "Record<string, string | number>", default = "nil", required = false, description = "Per-instance inline CSS overrides applied to the outer control wrapper." },
            { name = "disabled", type = "boolean", default = "false", required = false, description = "Disables pointer/keyboard activation." },
        },
        playground = {
            initialState = {
                label = "Revoke Trust",
                height = 34,
                disabled = false,
            },
            controls = {
                { key = "label", label = "Label", kind = "input" },
                { key = "height", label = "Height (px)", kind = "slider", min = 22, max = 56, step = 2 },
                { key = "disabled", label = "Disabled", kind = "checkbox" },
            },
            render = function(s, kit)
                return kit.DangerButton({
                    id = "pg_danger_btn",
                    label = s.label,
                    appearance = { height = tonumber(s.height) or 34, sizing = "uniform" },
                    disabled = s.disabled == true,
                    action = "demo_danger_click",
                })
            end,
        },
        examples = {
            {
                id = "destructive_row",
                title = "Destructive Confirmation Row",
                description = "Pairs a safe `StandardButton` escape path beside `DangerButton` for native DLL trust revocation.",
                codeLuau = [[local UiKit = api.ui.kit

local row = UiKit.Row({
    UiKit.StandardButton({ id = "keep_btn", label = "Keep Current", action = "keep_trust" }),
    UiKit.DangerButton({ id = "revoke_btn", label = "Revoke & Unload", action = "revoke_trust" }),
})]],
                codeTsx = [[import { DangerButton, Row, StandardButton } from "simoder-base/ui/jsx-runtime";

export function RevokePrompt({ onKeep, onRevoke }: { onKeep: () => void; onRevoke: () => void }) {
    return (
        <Row>
            <StandardButton id="keep_btn" label="Keep Current" onClick={onKeep} />
            <DangerButton id="revoke_btn" label="Revoke & Unload" onClick={onRevoke} />
        </Row>
    );
}]],
                codeJsx = [[import { DangerButton, Row, StandardButton } from "simoder-base/ui/jsx-runtime";

export function RevokePrompt({ onKeep, onRevoke }) {
    return (
        <Row>
            <StandardButton id="keep_btn" label="Keep Current" onClick={onKeep} />
            <DangerButton id="revoke_btn" label="Revoke & Unload" onClick={onRevoke} />
        </Row>
    );
}]],
                render = function(kit)
                    return kit.Row({
                        kit.StandardButton({ id = "ex_dng_keep", label = "Keep Current", action = "ex_keep" }),
                        kit.DangerButton({ id = "ex_dng_revoke", label = "Revoke & Unload", action = "ex_revoke" }),
                    })
                end,
            },
            {
                id = "style_override",
                title = "Per-Instance Style Override",
                description = "Applies `style = { marginLeft = '12px' }` and compact `26px` uniform scaling without altering global stylesheets.",
                codeLuau = [[local UiKit = api.ui.kit

local compactDanger = UiKit.DangerButton({
    id = "compact_delete",
    label = "Delete Snapshot",
    appearance = { height = 26, sizing = "uniform" },
    style = { marginLeft = "12px" },
    action = "delete_snapshot",
})]],
                codeTsx = [[import { DangerButton } from "simoder-base/ui/jsx-runtime";

export const DeleteSnapshotButton = () => (
    <DangerButton
        id="compact_delete"
        label="Delete Snapshot"
        appearance={{ height: 26, sizing: "uniform" }}
        style={{ marginLeft: "12px" }}
        onClick={() => {}}
    />
);]],
                codeJsx = [[import { DangerButton } from "simoder-base/ui/jsx-runtime";

export const DeleteSnapshotButton = () => (
    <DangerButton
        id="compact_delete"
        label="Delete Snapshot"
        appearance={{ height: 26, sizing: "uniform" }}
        style={{ marginLeft: "12px" }}
        onClick={() => {}}
    />
);]],
                render = function(kit)
                    return kit.DangerButton({
                        id = "ex_dng_style",
                        label = "Delete Snapshot",
                        appearance = { height = 26, sizing = "uniform" },
                        style = { marginLeft = "12px" },
                        action = "ex_delete_snapshot",
                    })
                end,
            },
        },
    },
    {
        id = "play_button",
        origin = "vanilla",
        path = { "Vanilla (scrui)", "Buttons" },
        title = "PlayButton",
        summary = "SimCity Main Menu hero Play/Resume control (`0x4C4E6600#237051648`) with bold `EAAGSimCityStdBk` typography and native rollover/click audio.",
        sourceRef = "0x4C4E6600#237051648",
        props = {
            { name = "label", type = "string", default = "nil", required = false, description = "Hero button caption (e.g. `PLAY`, `RESUME`, `MODS`)." },
            { name = "appearance", type = "{ height?: number, sizing?: 'uniform' }", default = "nil", required = false, description = "Uniform height scaling (`24px` for Launcher strip up to `54px` for Main Menu hub)." },
            { name = "action", type = "string", default = "nil", required = false, description = "Action identifier emitted on click." },
            { name = "disabled", type = "boolean", default = "false", required = false, description = "Disables button state and audio." },
        },
        playground = {
            initialState = {
                label = "PLAY",
                height = 46,
                disabled = false,
            },
            controls = {
                { key = "label", label = "Label", kind = "input" },
                { key = "height", label = "Height (px)", kind = "slider", min = 24, max = 64, step = 2 },
                { key = "disabled", label = "Disabled", kind = "checkbox" },
            },
            render = function(s, kit)
                return kit.PlayButton({
                    id = "pg_play_btn",
                    label = s.label,
                    appearance = { height = tonumber(s.height) or 46, sizing = "uniform" },
                    disabled = s.disabled == true,
                    action = "demo_play_click",
                })
            end,
        },
        examples = {
            {
                id = "main_menu_scale",
                title = "Main Menu Hub Scale",
                description = "Full-height Main Menu hero button (`48px`) used for primary entry points such as `PLAY` and `MODS`.",
                codeLuau = [[local UiKit = api.ui.kit

local playBtn = UiKit.PlayButton({
    id = "hub_mods_btn",
    label = "MODS",
    appearance = { height = 48, sizing = "uniform" },
    action = "open_mods",
})]],
                codeTsx = [[import { PlayButton } from "simoder-base/ui/jsx-runtime";

export const MainMenuModsButton = () => (
    <PlayButton id="hub_mods_btn" label="MODS" appearance={{ height: 48, sizing: "uniform" }} onClick={() => {}} />
);]],
                codeJsx = [[import { PlayButton } from "simoder-base/ui/jsx-runtime";

export const MainMenuModsButton = () => (
    <PlayButton id="hub_mods_btn" label="MODS" appearance={{ height: 48, sizing: "uniform" }} onClick={() => {}} />
);]],
                render = function(kit)
                    return kit.PlayButton({
                        id = "ex_play_hub",
                        label = "MODS",
                        appearance = { height = 48, sizing = "uniform" },
                        action = "ex_play_hub",
                    })
                end,
            },
            {
                id = "launcher_compact",
                title = "Compact Launcher Scale (height = 24)",
                description = "Scales `PlayButton` down to `24px` to fit compact top strips while preserving native 9-slice caps.",
                codeLuau = [[local UiKit = api.ui.kit

local miniPlay = UiKit.PlayButton({
    id = "launcher_play_btn",
    label = "LAUNCH",
    appearance = { height = 24, sizing = "uniform" },
    action = "quick_launch",
})]],
                codeTsx = [[import { PlayButton } from "simoder-base/ui/jsx-runtime";

export const CompactPlayButton = () => (
    <PlayButton id="launcher_play_btn" label="LAUNCH" appearance={{ height: 24, sizing: "uniform" }} onClick={() => {}} />
);]],
                codeJsx = [[import { PlayButton } from "simoder-base/ui/jsx-runtime";

export const CompactPlayButton = () => (
    <PlayButton id="launcher_play_btn" label="LAUNCH" appearance={{ height: 24, sizing: "uniform" }} onClick={() => {}} />
);]],
                render = function(kit)
                    return kit.PlayButton({
                        id = "ex_play_24",
                        label = "LAUNCH",
                        appearance = { height = 24, sizing = "uniform" },
                        action = "ex_play_24",
                    })
                end,
            },
        },
    },
    {
        id = "menu_button",
        origin = "vanilla",
        path = { "Vanilla (scrui)", "Buttons" },
        title = "MenuButton",
        summary = "In-game Options / ESC menu action button (`200x30`) deserialized directly from `Layouts/GlobalUI2.js#212665064`.",
        sourceRef = "Layouts/GlobalUI2.js#212665064",
        props = {
            { name = "label", type = "string", default = "nil", required = false, description = "Centered caption rendered inside the native `cText` label child." },
            { name = "action", type = "string", default = "nil", required = false, description = "Action identifier dispatched on click." },
            { name = "badge", type = "string", default = "nil", required = false, description = "Optional counter badge." },
            { name = "disabled", type = "boolean", default = "false", required = false, description = "Disables interaction." },
        },
        playground = {
            initialState = { label = "Mods", disabled = false },
            controls = {
                { key = "label", label = "Label", kind = "input" },
                { key = "disabled", label = "Disabled", kind = "checkbox" },
            },
            render = function(s, kit)
                return kit.MenuButton({ id = "pg_menu_btn", label = s.label, disabled = s.disabled == true, action = "demo_menu_click" })
            end,
        },
        examples = {},
    },
}

return table.freeze(PAGES)
