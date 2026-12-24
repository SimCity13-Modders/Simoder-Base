-- Compositional multi-mod declarative UI patch manager for Simoder-Base.
-- Allows multiple mods (including Simoder-Base's own mods-ui) to contribute
-- patches to the same game view and slot safely with deterministic ordering,
-- replace_slot conflict detection, owner generation revocation, and safe event routing.

local UiKit = require("../lib/ui-kit")
local Budgets = require("../lib/budgets")

local exports = {}

local VALID_OPS = {
    append = true,
    prepend = true,
    insert_before = true,
    insert_after = true,
    replace_slot = true,
    replace = true,
    remove = true,
    modify_props = true,
}

local VALID_KINDS = {
    button = true,
    panel = true,
    modal = true,
    row = true,
    text = true,
    badge = true,
    notification_indicator = true,
    toggle = true,
    divider = true,
    input = true,
    select = true,
    slider = true,
    checkbox = true,
    tabs = true,
    tab = true,
    progress = true,
    keybind = true,
    window = true,
    hud_dock = true,
    toolbar_button = true,
    icon = true,
    icon_button = true,
    split_view = true,
    preview_stage = true,
    game_layout = true,
    custom_round_button = true,
    custom_icon_button = true,
    custom_button = true,
    custom_window_controls = true,
    custom_app_bar = true,
    app_bar = true,
    custom_combo_box = true,
    combo_box = true,
    custom_slider = true,
    custom_keybind = true,
    custom_tabs = true,
    custom_palette_tabs = true,
    custom_progress = true,
    custom_progress_bar = true,
    custom_notification_indicator = true,
    custom_pagination_dots = true,
    custom_carousel = true,
    tree_table = true,
    custom_tree_table = true,
    tree_table_row = true,
    accordion = true,
    custom_accordion = true,
    accordion_item = true,
    launcher_shell = true,
    app_shell = true,
}

local LEGACY_ALIAS_MAP = {
    ["simoder:button.standard"] = "0x17A4BA99#241725112",
    ["simoder:button.confirm"] = "0x0BDF6A39#250014816",
    ["simoder:button.danger"] = "0x0BDF6A39#250014817",
    ["simoder:launcher.close"] = "0xC3969E96#245250668",
    ["simoder:launcher.minimize"] = "0xC3969E96#245250678",
    ["simoder:input"] = "0x3C432A3C#226152775",
    ["simoder:select"] = "Layouts/GlobalUI/SettingsDropdown.js",
    ["simoder:checkbox"] = "Layouts/GlobalUI/SettingsCheckbox.js",
    ["simoder:slider"] = "Layouts/GlobalUI/SettingsSlider.js",
    ["simoder:progress"] = "Layouts/Region/ProgressBar_horizontal.js",
    ["simoder:tabs"] = "0xBA64B338#204051110",
    ["simoder:tree.folder"] = "0x99664CD5#240602255",
    ["simoder:tree.item"] = "0x21B0EFBC#246360711",
}

local function resolveCanonicalLayoutRef(raw)
    if type(raw) == "string" and LEGACY_ALIAS_MAP[raw] then
        return LEGACY_ALIAS_MAP[raw]
    end
    return raw
end

local FORBIDDEN_KEYS = {
    html = true,
    innerHTML = true,
    outerHTML = true,
    script = true,
    js = true,
    onclick = true,
    onClick = true,
}

local LIST_NODE_KEYS = { "rows", "items", "slides", "toolbar", "tabs" }
local COLLECTION_ERRORS = {
    expandedIds = "UI_TOO_MANY_EXPANDED_IDS",
    layoutRefs = "UI_TOO_MANY_LAYOUT_REFS",
    columns = "UI_TOO_MANY_COLUMNS",
    cells = "UI_TOO_MANY_CELLS",
    rows = "UI_TOO_MANY_ROWS",
    items = "UI_TOO_MANY_ITEMS",
    slides = "UI_TOO_MANY_SLIDES",
    toolbar = "UI_TOO_MANY_TOOLBAR",
    tabs = "UI_TOO_MANY_TABS",
}

--[[ @summary Record one over-budget UI rejection and raise its bounded diagnostic code. @param budgets Resolved budget owner. @param key Budget key. @param code Error code. ]]
local function reject(budgets, key, code)
    budgets.recordViolation(key)
    error(code, 0)
end

local function sanitizeOptionalInt(value, fieldName)
    if value == nil then
        return nil
    end
    if type(value) ~= "number" or math.floor(value) ~= value then
        error("UI_INVALID_INT_" .. string.upper(fieldName), 0)
    end
    return value
end

local function sanitizeOptionalNumber(value, fieldName)
    if value == nil then
        return nil
    end
    if type(value) ~= "number" or value ~= value or value == math.huge or value == -math.huge then
        error("UI_INVALID_NUMBER_" .. string.upper(fieldName), 0)
    end
    return value
end

local function sanitizeOptionalBool(value, fieldName)
    if value == nil then
        return nil
    end
    if type(value) ~= "boolean" then
        error("UI_INVALID_BOOL_" .. string.upper(fieldName), 0)
    end
    return value
end

local function sanitizeNode(node, depth, counter, limits, budgets)
    --[[ @summary Validate one text-like field and record over-budget length rejections. ]]
    local function sanitizeOptionalText(value, fieldName)
        if value == nil then
            return nil
        end
        if type(value) ~= "string" then
            error("UI_INVALID_TEXT_" .. string.upper(fieldName), 0)
        end
        if #value > limits.textLength then
            reject(budgets, "ui.textLength", "UI_INVALID_TEXT_" .. string.upper(fieldName))
        end
        return value
    end
    --[[ @summary Validate the CSS class allowlist and record over-budget length rejections. ]]
    local function sanitizeOptionalClassName(value)
        if value == nil then
            return nil
        end
        if type(value) ~= "string" then
            error("UI_INVALID_CLASS_NAME", 0)
        end
        if #value > limits.classNameLength then
            reject(budgets, "ui.classNameLength", "UI_INVALID_CLASS_NAME")
        end
        if string.find(value, "[^%w _%-]") ~= nil then
            error("UI_INVALID_CLASS_NAME", 0)
        end
        return value
    end
    if type(node) ~= "table" then
        error("UI_INVALID_NODE", 0)
    end
    if depth > limits.nodeDepth then
        reject(budgets, "ui.nodeDepth", "UI_NODE_DEPTH_EXCEEDED")
    end
    counter.count += 1
    if counter.count > limits.nodesPerPatch then
        reject(budgets, "ui.nodesPerPatch", "UI_NODE_COUNT_EXCEEDED")
    end
    for k, _ in node do
        if FORBIDDEN_KEYS[k] then
            error("UI_FORBIDDEN_RAW_KEY:" .. tostring(k), 0)
        end
    end
    local kind = node.kind
    if type(kind) ~= "string" or not VALID_KINDS[kind] then
        error("UI_UNKNOWN_NODE_KIND:" .. tostring(kind), 0)
    end
    local clean = {
        kind = kind,
        id = sanitizeOptionalText(node.id, "id"),
        label = sanitizeOptionalText(node.label, "label"),
        title = sanitizeOptionalText(node.title, "title"),
        text = sanitizeOptionalText(node.text, "text"),
        badge = sanitizeOptionalText(node.badge, "badge"),
        action = sanitizeOptionalText(node.action, "action"),
        tone = sanitizeOptionalText(node.tone, "tone"),
        value = resolveCanonicalLayoutRef(sanitizeOptionalText(node.value, "value")),
        placeholder = sanitizeOptionalText(node.placeholder, "placeholder"),
        source = resolveCanonicalLayoutRef(sanitizeOptionalText(node.source, "source")),
        min = sanitizeOptionalNumber(node.min, "min"),
        max = sanitizeOptionalNumber(node.max, "max"),
        step = sanitizeOptionalNumber(node.step, "step"),
        className = sanitizeOptionalClassName(node.className),
        tooltip = sanitizeOptionalText(node.tooltip, "tooltip"),
        icon = sanitizeOptionalText(node.icon, "icon"),
        variant = sanitizeOptionalText(node.variant, "variant"),
        shape = sanitizeOptionalText(node.shape, "shape"),
        size = sanitizeOptionalText(node.size, "size"),
        placement = sanitizeOptionalText(node.placement, "placement"),
        dragTarget = sanitizeOptionalText(node.dragTarget, "drag_target"),
        titleId = sanitizeOptionalText(node.titleId, "title_id"),
        selectedId = sanitizeOptionalText(node.selectedId, "selected_id"),
        expandAction = sanitizeOptionalText(node.expandAction, "expand_action"),
        minimizeId = sanitizeOptionalText(node.minimizeId, "minimize_id"),
        minimizeAction = sanitizeOptionalText(node.minimizeAction, "minimize_action"),
        minimizeTooltip = sanitizeOptionalText(node.minimizeTooltip, "minimize_tooltip"),
        maximizeId = sanitizeOptionalText(node.maximizeId, "maximize_id"),
        maximizeAction = sanitizeOptionalText(node.maximizeAction, "maximize_action"),
        maximizeTooltip = sanitizeOptionalText(node.maximizeTooltip, "maximize_tooltip"),
        restoreTooltip = sanitizeOptionalText(node.restoreTooltip, "restore_tooltip"),
        closeId = sanitizeOptionalText(node.closeId, "close_id"),
        closeAction = sanitizeOptionalText(node.closeAction, "close_action"),
        closeTooltip = sanitizeOptionalText(node.closeTooltip, "close_tooltip"),
        dotsId = sanitizeOptionalText(node.dotsId, "dots_id"),
        closable = sanitizeOptionalBool(node.closable, "closable"),
        minimizable = sanitizeOptionalBool(node.minimizable, "minimizable"),
        maximizable = sanitizeOptionalBool(node.maximizable, "maximizable"),
        maximized = sanitizeOptionalBool(node.maximized, "maximized"),
        nativeMaximize = sanitizeOptionalBool(node.nativeMaximize, "native_maximize"),
        inline = sanitizeOptionalBool(node.inline, "inline"),
        selected = sanitizeOptionalBool(node.selected, "selected"),
        active = sanitizeOptionalBool(node.active, "active"),
        expanded = sanitizeOptionalBool(node.expanded, "expanded"),
        defaultExpanded = sanitizeOptionalBool(node.defaultExpanded, "default_expanded"),
        expandable = sanitizeOptionalBool(node.expandable, "expandable"),
        multiple = sanitizeOptionalBool(node.multiple, "multiple"),
        showHeader = sanitizeOptionalBool(node.showHeader, "show_header"),
        defaultX = sanitizeOptionalInt(node.defaultX, "default_x"),
        defaultY = sanitizeOptionalInt(node.defaultY, "default_y"),
        width = sanitizeOptionalInt(node.width, "width"),
        height = sanitizeOptionalInt(node.height, "height"),
        buttonSize = sanitizeOptionalInt(node.buttonSize, "button_size"),
        dotSize = sanitizeOptionalInt(node.dotSize, "dot_size"),
        activeIndex = sanitizeOptionalInt(node.activeIndex, "active_index"),
        maxHeight = sanitizeOptionalInt(node.maxHeight, "max_height"),
        count = sanitizeOptionalInt(node.count, "count"),
        visible = sanitizeOptionalBool(node.visible, "visible"),
        selectable = sanitizeOptionalBool(node.selectable, "selectable"),
        disabled = node.disabled == true,
        options = {},
        children = {},
    }
    if node.anchor ~= nil then
        local anchor = node.anchor
        if type(anchor) ~= "table" or type(anchor.target) ~= "number" or anchor.target <= 0
            or anchor.target ~= math.floor(anchor.target) or anchor.placement ~= "after"
            or anchor.align ~= "center" or type(anchor.gap) ~= "number"
            or anchor.gap < 0 or anchor.gap ~= math.floor(anchor.gap) then
            error("UI_INVALID_ANCHOR", 0)
        end
        if anchor.gap > limits.anchorGap then
            reject(budgets, "ui.anchorGap", "UI_INVALID_ANCHOR")
        end
        clean.anchor = { target = anchor.target, placement = anchor.placement, gap = anchor.gap, align = anchor.align }
    end
    if node.style ~= nil then
        if type(node.style) ~= "table" then
            error("UI_INVALID_STYLE", 0)
        end
        local cleanStyle = {}
        local styleCount = 0
        for sk, sv in pairs(node.style) do
            local validKey = type(sk) == "string" and #sk >= 1 and #sk <= limits.styleKeyLength
                and string.match(sk, "^[A-Za-z][A-Za-z0-9%-]*$") ~= nil
            local strVal = nil
            local validValue = false
            if validKey and sv ~= nil then
                strVal = type(sv) == "number" and (tostring(sv) .. "px") or tostring(sv)
                if #strVal > 0 and #strVal <= limits.styleValueLength and string.find(strVal, "[;{}<>]") == nil then
                    local lower = string.lower(strVal)
                    validValue = not string.find(lower, "url(", 1, true)
                        and not string.find(lower, "expression(", 1, true)
                        and not string.find(lower, "javascript:", 1, true)
                        and not string.find(lower, "@import", 1, true)
                end
            end
            if validValue then
                styleCount += 1
                if styleCount <= limits.styleEntries then
                    cleanStyle[sk] = strVal
                end
            else
                budgets.recordDrop("ui.styleInvalid")
            end
        end
        if styleCount > limits.styleEntries then
            reject(budgets, "ui.styleEntries", "UI_TOO_MANY_STYLE_ENTRIES")
        end
        if styleCount > 0 then
            clean.style = cleanStyle
        end
    end
    if clean.min ~= nil and clean.max ~= nil and clean.min > clean.max then
        error("UI_INVALID_RANGE", 0)
    end
    if clean.step ~= nil and clean.step <= 0 then
        error("UI_INVALID_STEP", 0)
    end
    if node.checked ~= nil then
        if type(node.checked) ~= "boolean" then
            error("UI_INVALID_CHECKED", 0)
        end
        clean.checked = node.checked
    end
    if node.options ~= nil then
        if type(node.options) ~= "table" then
            error("UI_INVALID_OPTIONS", 0)
        end
        for i, opt in ipairs(node.options) do
            if i > limits.selectOptions then
                reject(budgets, "ui.selectOptions", "UI_TOO_MANY_OPTIONS")
            end
            if type(opt) ~= "table" then
                error("UI_INVALID_OPTION", 0)
            end
            for k, _ in opt do
                if FORBIDDEN_KEYS[k] then
                    error("UI_FORBIDDEN_RAW_KEY:" .. tostring(k), 0)
                end
            end
            local optVal = sanitizeOptionalText(opt.value, "option_value")
            if optVal == nil then
                error("UI_OPTION_VALUE_REQUIRED", 0)
            end
            local optLbl = sanitizeOptionalText(opt.label, "option_label") or optVal
            clean.options[i] = { value = optVal, label = optLbl }
        end
    end
    if node.drawable ~= nil then
        if type(node.drawable) ~= "table" then
            error("UI_INVALID_DRAWABLE", 0)
        end
        local drKind = node.drawable.kind
        if drKind ~= "css" and drKind ~= "nine_slice" and drKind ~= "image" then
            error("UI_INVALID_DRAWABLE_KIND", 0)
        end
        if type(node.drawable.states) ~= "table" or #node.drawable.states == 0 then
            error("UI_INVALID_DRAWABLE_STATES", 0)
        end
        if #node.drawable.states > limits.drawableStates then
            reject(budgets, "ui.drawableStates", "UI_INVALID_DRAWABLE_STATES")
        end
        local cleanStates = {}
        for i, st in ipairs(node.drawable.states) do
            cleanStates[i] = sanitizeOptionalText(st, "drawable_state") or ""
        end
        clean.drawable = {
            kind = drKind,
            states = cleanStates,
            borderWidth = sanitizeOptionalInt(node.drawable.borderWidth, "border_width"),
        }
    end
    if node.children ~= nil then
        if type(node.children) ~= "table" then
            error("UI_INVALID_CHILDREN", 0)
        end
        for i, child in ipairs(node.children) do
            clean.children[i] = sanitizeNode(child, depth + 1, counter, limits, budgets)
        end
    end
    if type(node.appearance) == "table" then
        clean.appearance = {
            sizing = sanitizeOptionalText(node.appearance.sizing, "appearance_sizing"),
            height = sanitizeOptionalInt(node.appearance.height, "appearance_height"),
        }
    end
    for _, listKey in ipairs({ "expandedIds", "layoutRefs" }) do
        if type(node[listKey]) == "table" then
            local arr = {}
            local limit = listKey == "expandedIds" and limits.expandedIds or limits.layoutRefs
            for i, v in ipairs(node[listKey]) do
                if i > limit then
                    reject(budgets, "ui." .. listKey, COLLECTION_ERRORS[listKey])
                end
                arr[i] = resolveCanonicalLayoutRef(sanitizeOptionalText(tostring(v), listKey))
            end
            clean[listKey] = arr
        end
    end
    if type(node.columns) == "table" then
        local cols = {}
        for i, col in ipairs(node.columns) do
            if i > limits.columns then
                reject(budgets, "ui.columns", COLLECTION_ERRORS.columns)
            end
            if type(col) == "table" then
                cols[i] = {
                    key = sanitizeOptionalText(col.key, "col_key"),
                    label = sanitizeOptionalText(col.label, "col_label"),
                    align = sanitizeOptionalText(col.align, "col_align"),
                    width = type(col.width) == "number" and sanitizeOptionalInt(col.width, "col_width")
                        or sanitizeOptionalText(col.width, "col_width"),
                }
            elseif type(col) == "string" then
                cols[i] = sanitizeOptionalText(col, "col_label")
            else
                budgets.recordDrop("ui.columnsInvalid")
            end
        end
        clean.columns = cols
    end
    if type(node.cells) == "table" then
        local cells = {}
        for i, cell in ipairs(node.cells) do
            if i > limits.cells then
                reject(budgets, "ui.cells", COLLECTION_ERRORS.cells)
            end
            if type(cell) == "table" and cell.kind ~= nil then
                cells[i] = sanitizeNode(cell, depth + 1, counter, limits, budgets)
            elseif cell ~= nil then
                cells[i] = sanitizeOptionalText(tostring(cell), "cell_text")
            end
        end
        clean.cells = cells
    end
    for _, nodeListKey in ipairs(LIST_NODE_KEYS) do
        if type(node[nodeListKey]) == "table" then
            local arr = {}
            for i, item in ipairs(node[nodeListKey]) do
                if i > limits.listItems then
                    reject(budgets, "ui.listItems", COLLECTION_ERRORS[nodeListKey])
                end
                arr[i] = sanitizeNode(item, depth + 1, counter, limits, budgets)
            end
            clean[nodeListKey] = arr
        end
    end
    if type(node.appBar) == "table" then
        clean.appBar = sanitizeNode(node.appBar, depth + 1, counter, limits, budgets)
    end
    if type(node.windowControls) == "table" then
        clean.windowControls = sanitizeNode(node.windowControls, depth + 1, counter, limits, budgets)
    end
    local autoRefs = {}
    if kind == "modal" or kind == "window" then
        if clean.closable ~= false and clean.action ~= nil then
            table.insert(autoRefs, "0xC3969E96#245250668")
        end
        if clean.minimizable == true then
            table.insert(autoRefs, "0xC3969E96#245250678")
        end
    elseif kind == "panel" then
        if clean.closable == true or clean.tone == "closable" then
            table.insert(autoRefs, "0xC3969E96#245250668")
        end
        if clean.tone == "tree_item" and #clean.children > 0 then
            table.insert(autoRefs, "0x99664CD5#240602255")
        end
    elseif kind == "button" or kind == "icon_button" then
        if clean.tone == "close" or clean.tone == "close-inline" or clean.variant == "close" or clean.icon == "close" then
            table.insert(autoRefs, "0xC3969E96#245250668")
        elseif clean.tone == "minimize" or clean.tone == "minimize-inline" or clean.variant == "minimize" or clean.icon == "minimize" then
            table.insert(autoRefs, "0xC3969E96#245250678")
        end
    end
    if #autoRefs > 0 then
        clean.layoutRefs = clean.layoutRefs or {}
        for _, r in ipairs(autoRefs) do
            table.insert(clean.layoutRefs, r)
        end
    end
    return clean
end

local function cloneObservation(obs)
    local views = {}
    if type(obs) == "table" and type(obs.activeViews) == "table" then
        for i, view in ipairs(obs.activeViews) do
            views[i] = tostring(view)
        end
    end
    return {
        phase = (type(obs) == "table" and type(obs.phase) == "string" and obs.phase) or "cold",
        activeViews = views,
        locale = (type(obs) == "table" and type(obs.locale) == "string" and #obs.locale > 0 and obs.locale) or "en-us",
    }
end

local function namespacedId(ownerModId, patchId)
    local prefix = ownerModId .. "."
    if string.sub(patchId, 1, #prefix) == prefix then
        return patchId
    end
    return prefix .. patchId
end

exports.create = function(host, registry, budgets)
    local resolved = budgets
    if type(resolved) ~= "table" or type(resolved.ui) ~= "table" then
        resolved = Budgets.create(host)
    end
    local limits = resolved.ui
    local hostUi = (type(host) == "table" and type(host.ui) == "table") and host.ui or nil
    local stopped = false
    local revision = 0
    local patches = {}
    local handlers = {}
    local activeGenerations = {}
    local preparing = nil
    local dirty = false
    local conflicts = {}
    local observation = {
        phase = "cold",
        activeViews = {},
        locale = "en-us",
    }

    local function ensureRunning()
        if stopped then
            error("UI_MANAGER_STOPPED", 0)
        end
    end

    local function composeSorted()
        local list = {}
        for _, patch in patches do
            table.insert(list, patch)
        end
        table.sort(list, function(a, b)
            if a.view ~= b.view then return a.view < b.view end
            if a.slot ~= b.slot then return a.slot < b.slot end
            if a.priority ~= b.priority then return a.priority < b.priority end
            if a.ownerModId ~= b.ownerModId then return a.ownerModId < b.ownerModId end
            return a.patchId < b.patchId
        end)

        local winners = {}
        local composed = {}
        local detected = {}
        for _, patch in ipairs(list) do
            if patch.op == "replace_slot" then
                local targetKey = patch.target or "__default__"
                local key = patch.view .. "\0" .. patch.slot .. "\0" .. targetKey
                local winner = winners[key]
                if winner then
                    table.insert(detected, {
                        view = patch.view,
                        slot = patch.slot,
                        target = targetKey,
                        winnerPatchId = winner,
                        loserPatchId = patch.patchId,
                    })
                else
                    winners[key] = patch.patchId
                    table.insert(composed, patch)
                end
            else
                table.insert(composed, patch)
            end
        end
        conflicts = detected
        return composed
    end

    --[[ @summary Publish pending composition or capture it in the current native reload draft. ]]
    local function commitIfDirty(stageReload)
        if (preparing and not stageReload) or not dirty then
            return revision
        end
        local composed = composeSorted()
        if hostUi and type(hostUi.commitPatches) == "function" then
            hostUi.commitPatches(revision, composed)
        end
        dirty = false
        return revision
    end

    --[[ @summary Require a non-empty identifier within the configured byte budget. @param value Candidate string. @param errCode Stable error code. ]]
    local function assertNonEmptyString(value, errCode)
        if type(value) ~= "string" or #value == 0 then
            error(errCode, 0)
        end
        if #value > limits.idLength then
            resolved.recordViolation("ui.idLength")
            error(errCode, 0)
        end
    end

    local function registerPatch(descriptor, handlerFn)
        ensureRunning()
        if type(descriptor) ~= "table" then
            error("UI_INVALID_DESCRIPTOR", 0)
        end
        assertNonEmptyString(descriptor.ownerModId, "UI_INVALID_OWNER_MOD_ID")
        local gen = descriptor.ownerGeneration
        if type(gen) ~= "number" or gen < 1 or math.floor(gen) ~= gen then
            error("UI_INVALID_OWNER_GENERATION", 0)
        end
        assertNonEmptyString(descriptor.patchId, "UI_INVALID_PATCH_ID")
        assertNonEmptyString(descriptor.view, "UI_INVALID_VIEW")
        assertNonEmptyString(descriptor.slot, "UI_INVALID_SLOT")

        local op = descriptor.op or "append"
        if type(op) ~= "string" or not VALID_OPS[op] then
            error("UI_UNKNOWN_OP:" .. tostring(op), 0)
        end
        local priority = descriptor.priority or 0
        if type(priority) ~= "number" or math.floor(priority) ~= priority then
            error("UI_INVALID_PRIORITY", 0)
        end
        local target = nil
        if descriptor.target ~= nil then
            assertNonEmptyString(descriptor.target, "UI_INVALID_TARGET")
            target = descriptor.target
        end

        local rawExisting = patches[descriptor.patchId]
        if rawExisting and rawExisting.ownerModId ~= descriptor.ownerModId then
            error("UI_PATCH_ID_COLLISION:" .. tostring(descriptor.patchId), 0)
        end

        local fullId = namespacedId(descriptor.ownerModId, descriptor.patchId)
        local existing = patches[fullId]
        if existing and existing.ownerModId ~= descriptor.ownerModId then
            error("UI_PATCH_ID_COLLISION:" .. fullId, 0)
        end

        local cleanNode = if op == "remove" and descriptor.node == nil
            then { kind = "panel", id = "remove_placeholder" }
            else sanitizeNode(descriptor.node, 0, { count = 0 }, limits, resolved)
        patches[fullId] = {
            patchId = fullId,
            ownerModId = descriptor.ownerModId,
            ownerGeneration = gen,
            view = descriptor.view,
            slot = descriptor.slot,
            op = op,
            target = target,
            priority = priority,
            node = cleanNode,
        }
        if type(handlerFn) == "function" then
            handlers[fullId] = handlerFn
        elseif handlerFn == false then
            handlers[fullId] = nil
        end
        revision += 1
        dirty = true
        return revision, fullId
    end

    local function updatePatch(ownerModId, ownerGeneration, patchId, node, priority)
        ensureRunning()
        assertNonEmptyString(ownerModId, "UI_INVALID_OWNER_MOD_ID")
        assertNonEmptyString(patchId, "UI_INVALID_PATCH_ID")
        local fullId = namespacedId(ownerModId, patchId)
        local existing = patches[fullId]
        if not existing then
            error("UI_UNKNOWN_PATCH:" .. fullId, 0)
        end
        if existing.ownerModId ~= ownerModId or existing.ownerGeneration ~= ownerGeneration then
            error("UI_UNAUTHORIZED_PATCH_UPDATE:" .. fullId, 0)
        end
        existing.node = sanitizeNode(node, 0, { count = 0 }, limits, resolved)
        if priority ~= nil then
            if type(priority) ~= "number" or math.floor(priority) ~= priority then
                error("UI_INVALID_PRIORITY", 0)
            end
            existing.priority = priority
        end
        revision += 1
        dirty = true
        return revision
    end

    local function removePatch(ownerModId, patchId)
        ensureRunning()
        assertNonEmptyString(ownerModId, "UI_INVALID_OWNER_MOD_ID")
        assertNonEmptyString(patchId, "UI_INVALID_PATCH_ID")
        local fullId = namespacedId(ownerModId, patchId)
        local existing = patches[fullId]
        if existing and existing.ownerModId == ownerModId then
            patches[fullId] = nil
            handlers[fullId] = nil
            revision += 1
            dirty = true
            return true
        end
        return false
    end

    local function revokeOwnerGeneration(ownerModId, ownerGeneration)
        ensureRunning()
        assertNonEmptyString(ownerModId, "UI_INVALID_OWNER_MOD_ID")
        if ownerGeneration == nil or activeGenerations[ownerModId] == ownerGeneration then
            activeGenerations[ownerModId] = nil
        end
        local removed = 0
        for id, patch in patches do
            if patch.ownerModId == ownerModId
                and (ownerGeneration == nil or patch.ownerGeneration == ownerGeneration) then
                patches[id] = nil
                handlers[id] = nil
                removed += 1
            end
        end
        if removed > 0 then
            revision += 1
            dirty = true
        end
        return removed
    end

    local function observeViews()
        ensureRunning()
        if hostUi and type(hostUi.observeViews) == "function" then
            observation = cloneObservation(hostUi.observeViews())
        end
        return cloneObservation(observation)
    end

    local function listConflicts()
        ensureRunning()
        local out = {}
        for i, item in ipairs(conflicts) do
            out[i] = {
                view = item.view,
                slot = item.slot,
                target = item.target,
                winnerPatchId = item.winnerPatchId,
                loserPatchId = item.loserPatchId,
            }
        end
        return out
    end

    local function flush()
        ensureRunning()
        return commitIfDirty()
    end

    local function pollAndDispatch()
        ensureRunning()
        if preparing then error("UI_RELOAD_IN_PROGRESS", 0) end
        observeViews()
        commitIfDirty()
        local dispatched = 0
        if hostUi and type(hostUi.pollEvents) == "function" then
            local events = hostUi.pollEvents()
            if type(events) == "table" then
                for _, ev in ipairs(events) do
                    if type(ev) == "table" and type(ev.patchId) == "string" then
                        local handler = handlers[ev.patchId]
                        if type(handler) == "function" then
                            pcall(handler, ev)
                            dispatched += 1
                        end
                    end
                end
            end
        end
        commitIfDirty()
        return {
            revision = revision,
            observation = cloneObservation(observation),
            dispatched = dispatched,
        }
    end

    local function forMod(ownerModId, ownerGeneration)
        ensureRunning()
        assertNonEmptyString(ownerModId, "UI_INVALID_OWNER_MOD_ID")
        if type(ownerGeneration) ~= "number" or ownerGeneration < 1 or math.floor(ownerGeneration) ~= ownerGeneration then
            error("UI_INVALID_OWNER_GENERATION", 0)
        end
        activeGenerations[ownerModId] = ownerGeneration
        --[[ @summary Accept changes only from this owner's current generation. ]]
        local function ensureWritable()
            if activeGenerations[ownerModId] ~= ownerGeneration
                or (preparing and preparing.owner ~= ownerModId) then
                error("UI_INACTIVE_OWNER_GENERATION", 0)
            end
        end
        return table.freeze({
            kit = UiKit,
            register = function(desc, handlerFn)
                ensureWritable()
                if type(desc) ~= "table" then error("UI_INVALID_DESCRIPTOR", 0) end
                return registerPatch({
                    patchId = desc.patchId or desc.id,
                    ownerModId = ownerModId,
                    ownerGeneration = ownerGeneration,
                    view = desc.view or (desc.target and "*" or nil),
                    slot = desc.slot or "menu.actions",
                    op = desc.op or "append",
                    target = desc.target,
                    priority = desc.priority or 0,
                    node = desc.node,
                }, handlerFn)
            end,
            update = function(patchId, node, priority)
                ensureWritable()
                return updatePatch(ownerModId, ownerGeneration, patchId, node, priority)
            end,
            remove = function(patchId)
                ensureWritable()
                return removePatch(ownerModId, patchId)
            end,
            observeViews = observeViews,
            listConflicts = listConflicts,
            listGameLayouts = function()
                if hostUi and type(hostUi.listGameLayouts) == "function" then
                    local ok, list = pcall(hostUi.listGameLayouts)
                    if ok and type(list) == "table" then
                        return list
                    end
                end
                return {}
            end,
        })
    end

    local function stop()
        if stopped then
            return
        end
        stopped = true
        patches = {}
        handlers = {}
        conflicts = {}
        revision += 1
        dirty = false
        if hostUi and type(hostUi.commitPatches) == "function" then
            pcall(hostUi.commitPatches, revision, {})
        end
    end

    local manager = table.freeze({
        kit = UiKit,
        --[[ @summary Isolate replacement patches until the host commits their owner generation. ]]
        beginReload = function(ownerModId)
            ensureRunning()
            if preparing then error("UI_RELOAD_IN_PROGRESS", 0) end
            local oldPatches, oldHandlers, oldRevision, oldDirty, oldConflicts =
                patches, handlers, revision, dirty, conflicts
            local oldGeneration = activeGenerations[ownerModId]
            patches, handlers = table.clone(patches), table.clone(handlers)
            revokeOwnerGeneration(ownerModId, nil)
            local token = { owner = ownerModId }
            preparing = token
            return function(commit)
                if preparing ~= token then error("UI_RELOAD_TOKEN_EXPIRED", 0) end
                preparing = nil
                if not commit then
                    patches, handlers, revision, dirty, conflicts = oldPatches, oldHandlers, oldRevision, oldDirty, oldConflicts
                    activeGenerations[ownerModId] = oldGeneration
                end
            end
        end,
        --[[ @summary Capture the prepared composition before the host publishes this generation. ]]
        stageReloadPatches = function()
            if not preparing then error("UI_RELOAD_NOT_IN_PROGRESS", 0) end
            commitIfDirty(true)
        end,
        registerPatch = registerPatch,
        updatePatch = updatePatch,
        removePatch = removePatch,
        revokeOwnerGeneration = revokeOwnerGeneration,
        revokeMod = function(ownerModId)
            return revokeOwnerGeneration(ownerModId, nil)
        end,
        observeViews = observeViews,
        listConflicts = listConflicts,
        flush = flush,
        pollAndDispatch = pollAndDispatch,
        forMod = forMod,
        --[[ @summary Return the resolved UI budgets for diagnostics. ]]
        limits = function() return limits end,
        --[[ @summary Return configuration, rejection and drop telemetry. ]]
        telemetry = function() return resolved.report() end,
        stop = stop,
    })

    if hostUi and type(registry) == "table" and type(registry.install) == "function" then
        pcall(registry.install, "ui", manager)
    end

    return manager
end

exports.sanitizeNode = function(node, budgets)
    local resolved = budgets
    if type(resolved) ~= "table" or type(resolved.ui) ~= "table" then
        resolved = Budgets.create(nil)
    end
    return sanitizeNode(node, 1, { count = 0 }, resolved.ui, resolved)
end

return exports
