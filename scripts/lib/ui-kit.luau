--[[ @summary Shared SimCity 2013 GlassBox declarative UI primitives backed strictly by native .layout / scrui controls. ]]

local Tones = table.freeze({
    Default = "default",
    Primary = "primary",
    Confirm = "confirm",
    Warning = "warning",
    Danger = "danger",
    Info = "info",
    Muted = "muted",
    Title = "title",
    Code = "code",
    Footer = "footer",
    Scroll = "scroll",
    Close = "close",
    CloseInline = "close-inline",
    Minimize = "minimize",
    MinimizeInline = "minimize-inline",
    Icon = "icon",
    IconInline = "icon-inline",
    WindowControls = "window-controls",
    PaginationDots = "pagination-dots",
    TreeFolder = "tree_folder",
    TreeItem = "tree_item",
})

local Icons = table.freeze({
    Close = "close",
    Minimize = "minimize",
    Maximize = "maximize",
    Restore = "restore",
    Play = "play",
    Settings = "settings",
    Refresh = "refresh",
    Check = "check",
    Warning = "warning",
    Plus = "plus",
    ChevronLeft = "chevron-left",
    ChevronRight = "chevron-right",
    ChevronUp = "chevron-up",
    ChevronDown = "chevron-down",
})

local TabVariants = table.freeze({
    Palette = "palette",
    Horizontal = "horizontal",
})

local Animations = table.freeze({
    None = "",
    Fade = "simoder-anim-fade",
    SlideUp = "simoder-anim-slide-up",
    SlideDown = "simoder-anim-slide-down",
    Scale = "simoder-anim-scale",
})

--[[ @summary Original SimCity UI resource identifiers shared 1:1 across Luau, TSX, and JSX. ]]
local GameUi = table.freeze({
    MainMenu = table.freeze({
        PlayButton = "0x4C4E6600#237051648",
    }),
    Launcher = table.freeze({
        ViewUpdates = 242330041,
        CloseButton = "0xC3969E96#245250668",
        MinimizeButton = "0xC3969E96#245250678",
    }),
    Common = table.freeze({
        StandardButton = "0x17A4BA99#241725112",
        MenuButton = "Layouts/GlobalUI2.js#212665064",
        ConfirmButton = "0x0BDF6A39#250014816",
        DangerButton = "0x0BDF6A39#250014817",
        CloseButton = "Layouts/GlobalUI/CloseButton.js#240419369",
        InfoButton = "Layouts/GlobalUI/InfoButton.js",
        CategoryButton = "Layouts/Palette/CategoryButtonWithIcon2.js",
        ToggleButton = "Layouts/GlobalUI/toggleButton.js",
        TextInput = "0x3C432A3C#226152775",
        Dropdown = "Layouts/GlobalUI/SettingsDropdown.js",
        Slider = "Layouts/GlobalUI/SettingsSlider.js",
        Checkbox = "Layouts/GlobalUI/SettingsCheckbox.js",
        ProgressBar = "Layouts/Region/ProgressBar_horizontal.js",
        HorizontalTab = "0x14AB4FC4#242222015",
        PaletteTab = "0xBA64B338#204051110",
        PaletteTabStrip = table.freeze({ source = "0xE99FFF56", instanceId = 5 }),
        TreeFolder = "0x99664CD5#240602255",
        TreeItem = "0x21B0EFBC#246360711",
    }),
})

local function appendClassValue(out, val)
    if not val then return end
    local tv = type(val)
    if tv == "string" or tv == "number" then
        local trimmed = string.match(tostring(val), "^%s*(.-)%s*$")
        if trimmed and #trimmed > 0 then
            table.insert(out, trimmed)
        end
    elseif tv == "table" then
        for k, v in pairs(val) do
            if type(k) == "number" then
                appendClassValue(out, v)
            elseif v then
                table.insert(out, tostring(k))
            end
        end
    end
end

local function cx(...)
    local out = {}
    for i = 1, select("#", ...) do
        appendClassValue(out, select(i, ...))
    end
    return #out > 0 and table.concat(out, " ") or nil
end

local function cva(base, config)
    local cfg = config or {}
    local variants = cfg.variants or {}
    local defaults = cfg.defaultVariants or {}
    return function(props)
        local p = props or {}
        local parts = { base }
        for k, variantMap in pairs(variants) do
            local sel = p[k]
            if sel == nil then sel = defaults[k] end
            if sel ~= nil and variantMap[sel] ~= nil then
                table.insert(parts, variantMap[sel])
            end
        end
        if p.className then
            table.insert(parts, p.className)
        end
        return cx(table.unpack(parts))
    end
end

local iconButtonVariants = cva("simoder-icon-btn", {
    variants = {
        shape = {
            round = "simoder-icon-btn-round",
            square = "simoder-icon-btn-square",
        },
        size = {
            sm = "simoder-icon-btn-sm",
            md = "simoder-icon-btn-md",
            lg = "simoder-icon-btn-lg",
        },
        placement = {
            ["top-right"] = "simoder-close-btn",
            inline = "simoder-close-btn simoder-close-btn-inline",
        },
    },
    defaultVariants = {
        shape = "round",
        size = "md",
        placement = "inline",
    },
})

local NativeClasses = table.freeze({
    Backdrop = "Progress_Back",
    PanelBackground = "Panel_Background",
    PanelAllRounded = "Panel_Background_AllRounded",
    PanelAllSharp = "Panel_Background_AllSharp",
    NotificationBg = "NotificationBG",
    PanelFooter = "Panel_Footer",
    PanelRecessed = "Panel_Recessed_Background",
    PanelFlatBottom = "Panel_flatFill_Bottom",
    PanelHeader = "Panel_Header",
    CardWhite = "BuildingRollover_Background_White",
    HeaderBg = "FE_Header_BG",
    RecessedTile = "Browse_Tile_Recessed_SharpCorners",
    InsetFrame = "FE_Inset_Frame_Transparent",
    RolloverRecessed = "Rollover_Recessed",
    RolloverText = "Rollover_TextBackground",
    Divider = "HUD_Palette_Divider",
    TabBar = "FE-MainPanelNavContainer",
    PaletteTabBar = "Palette_tab",
    PaletteTabText = "textNavBarHeaderBold",
    TabButton = "Tab_Button_Horizonal_Gradient",
    TabButtonActive = "Tab_Btm_Normal_Rounded",
    Button = "cButton cButtonNormal",
    HeaderTitle = "Header_20_Center_Upper",
    SectionTitle = "Header_12_Center_Upper",
    TextHeader = "textRegionHeader",
    TextSection = "achievementModuleTitle",
    TextBody = "textPalettePanelinfoTextDark",
    TextMuted = "Body_10_LT_Vmid_Grey",
    TextInput = "textInputPadded textTextFieldInput",
    ButtonLabel = "Head_11_CR_Vmid_UC",
    BodyText = "Body_12_Left",
})

local Drawable = table.freeze({
    Css = function(states)
        assert(type(states) == "table" and #states > 0, "UI_KIT_DRAWABLE_STATES_REQUIRED")
        return { kind = "css", states = states }
    end,
    NineSlice = function(states, borderWidth)
        assert(type(states) == "table" and #states > 0, "UI_KIT_DRAWABLE_STATES_REQUIRED")
        return { kind = "nine_slice", states = states, borderWidth = borderWidth }
    end,
    Image = function(states)
        assert(type(states) == "table" and #states > 0, "UI_KIT_DRAWABLE_STATES_REQUIRED")
        return { kind = "image", states = states }
    end,
})

local function resolveVisible(opts)
    if type(opts) ~= "table" then return nil end
    if opts.isVisible ~= nil then return opts.isVisible == true end
    if opts.visible ~= nil then return opts.visible == true end
    return nil
end

local function withCommon(opts, node)
    if type(opts) ~= "table" then return node end
    if opts.style ~= nil and node.style == nil then node.style = opts.style end
    local vis = resolveVisible(opts)
    if vis ~= nil and node.visible == nil then node.visible = vis end
    if opts.width ~= nil and node.width == nil then node.width = opts.width end
    if opts.height ~= nil and node.height == nil then node.height = opts.height end
    if opts.children ~= nil and node.children == nil then node.children = opts.children end
    return node
end

local function resolveDefaultButtonSource(opts)
    if type(opts.source) == "string" and #opts.source > 0 then
        return opts.source
    end
    if opts.tone == Tones.Danger then
        return GameUi.Common.DangerButton
    elseif opts.tone == Tones.Primary or opts.tone == Tones.Confirm then
        return GameUi.Common.ConfirmButton
    end
    return GameUi.Common.StandardButton
end

local function buttonNode(opts)
    assert(type(opts) == "table", "UI_KIT_BUTTON_TABLE_REQUIRED")
    if opts.appearance ~= nil then
        assert(type(opts.appearance) == "table" and (opts.appearance.sizing == nil or opts.appearance.sizing == "uniform"), "UI_KIT_INVALID_SIZING")
        local height = opts.appearance.height
        assert(height == nil or (type(height) == "number" and height >= 1 and height <= 128 and height == math.floor(height)), "UI_KIT_INVALID_HEIGHT")
    end
    local explicitSource = (type(opts.source) == "string" and #opts.source > 0) and opts.source or nil
    local resolvedSource = resolveDefaultButtonSource(opts)
    return withCommon(opts, {
        kind = "game_layout",
        id = opts.id,
        source = explicitSource,
        label = opts.label,
        text = opts.copyText,
        badge = opts.badge,
        action = opts.action,
        tone = "native",
        value = resolvedSource,
        height = opts.appearance and opts.appearance.height,
        anchor = opts.anchor,
        tooltip = opts.tooltip,
        className = opts.className,
        checked = opts.checked == true,
        disabled = opts.disabled == true,
        children = opts.children,
    })
end

local function panelNode(opts)
    assert(type(opts) == "table", "UI_KIT_PANEL_TABLE_REQUIRED")
    local layoutRefs = nil
    if opts.closable == true or opts.tone == "closable" then
        layoutRefs = { GameUi.Launcher.CloseButton }
    end
    return withCommon(opts, {
        kind = "panel",
        id = opts.id,
        label = opts.label,
        text = opts.text,
        tone = opts.tone,
        closable = opts.closable,
        action = opts.action,
        className = opts.className,
        drawable = opts.drawable,
        selectable = opts.selectable,
        layoutRefs = layoutRefs,
        children = opts.children or {},
    })
end

local function rowNode(optsOrChildren)
    if type(optsOrChildren) == "table" and optsOrChildren.kind == nil and #optsOrChildren > 0 and optsOrChildren.children == nil then
        return { kind = "row", children = optsOrChildren }
    end
    local opts = optsOrChildren or {}
    return withCommon(opts, {
        kind = "row",
        id = opts.id,
        tone = opts.tone,
        className = opts.className,
        children = opts.children or {},
    })
end

local function modalNode(opts)
    assert(type(opts) == "table", "UI_KIT_MODAL_TABLE_REQUIRED")
    local children = {}
    if type(opts.body) == "table" then
        for _, child in ipairs(opts.body) do
            table.insert(children, child)
        end
    end
    if type(opts.footer) == "table" then
        local footerButtons = {}
        for _, child in ipairs(opts.footer) do
            table.insert(footerButtons, child)
        end
        table.insert(children, {
            kind = "row",
            id = opts.footerId,
            tone = Tones.Footer,
            children = footerButtons,
        })
    end
    return withCommon(opts, {
        kind = "modal",
        id = opts.id,
        label = opts.title or opts.label,
        action = opts.closeAction or opts.action,
        className = opts.className,
        layoutRefs = (opts.closeAction or opts.action) and { GameUi.Launcher.CloseButton } or nil,
        children = children,
    })
end

local function treeItemNode(opts)
    local safeOpts = opts or {}
    assert(type(safeOpts) == "table", "UI_KIT_TREE_ITEM_TABLE_REQUIRED")
    local kids = safeOpts.children or {}
    return withCommon(safeOpts, {
        kind = "panel",
        tone = Tones.TreeItem,
        source = safeOpts.source or GameUi.Common.TreeItem,
        id = safeOpts.id,
        label = safeOpts.label,
        badge = safeOpts.badge,
        tooltip = safeOpts.tooltip or safeOpts.label,
        action = safeOpts.action or "nav_select",
        placeholder = safeOpts.expandAction or "tree_toggle_sub",
        checked = safeOpts.active == true or safeOpts.checked == true,
        disabled = safeOpts.disabled == true,
        min = tonumber(safeOpts.depth) or 0,
        minimizable = safeOpts.expanded ~= false,
        className = safeOpts.className,
        layoutRefs = #kids > 0 and { GameUi.Common.TreeFolder } or nil,
        children = kids,
    })
end

local function treeFolderNode(opts)
    local safeOpts = opts or {}
    assert(type(safeOpts) == "table", "UI_KIT_TREE_FOLDER_TABLE_REQUIRED")
    return withCommon(safeOpts, {
        kind = "panel",
        tone = Tones.TreeFolder,
        source = safeOpts.source or GameUi.Common.TreeFolder,
        id = safeOpts.id,
        label = safeOpts.label,
        badge = safeOpts.badge,
        action = safeOpts.action or "tree_toggle",
        checked = safeOpts.expanded ~= false,
        min = tonumber(safeOpts.depth) or 0,
        className = safeOpts.className,
        children = safeOpts.children or {},
    })
end

local function selectNode(opts)
    assert(type(opts) == "table", "UI_KIT_SELECT_TABLE_REQUIRED")
    return withCommon(opts, {
        kind = "select",
        source = opts.source or GameUi.Common.Dropdown,
        id = opts.id,
        label = opts.label,
        value = opts.value,
        options = opts.options or {},
        action = opts.action,
        tone = opts.tone,
        className = opts.className,
        disabled = opts.disabled == true,
    })
end

local UiKit = {
    Tones = Tones,
    Icons = Icons,
    TabVariants = TabVariants,
    Animations = Animations,
    NativeClasses = NativeClasses,
    GameUi = GameUi,
    Drawable = Drawable,
    cx = cx,
    cva = cva,
    Button = buttonNode,
    StandardButton = function(opts)
        local copy = table.clone(opts or {})
        copy.source = copy.source or GameUi.Common.StandardButton
        return buttonNode(copy)
    end,
    MenuButton = function(opts)
        local copy = table.clone(opts or {})
        copy.source = copy.source or GameUi.Common.MenuButton
        return buttonNode(copy)
    end,
    ConfirmButton = function(opts)
        local copy = table.clone(opts or {})
        copy.source = copy.source or GameUi.Common.ConfirmButton
        return buttonNode(copy)
    end,
    PrimaryButton = function(opts)
        local copy = table.clone(opts or {})
        copy.source = copy.source or GameUi.Common.ConfirmButton
        return buttonNode(copy)
    end,
    WarningButton = function(opts)
        local copy = table.clone(opts or {})
        copy.source = copy.source or GameUi.Common.StandardButton
        return buttonNode(copy)
    end,
    DangerButton = function(opts)
        local copy = table.clone(opts or {})
        copy.source = copy.source or GameUi.Common.DangerButton
        return buttonNode(copy)
    end,
    PlayButton = function(opts)
        local copy = table.clone(opts or {})
        copy.source = copy.source or GameUi.MainMenu.PlayButton
        return buttonNode(copy)
    end,
    InfoButton = function(opts)
        local copy = table.clone(opts or {})
        copy.source = copy.source or GameUi.Common.InfoButton
        return buttonNode(copy)
    end,
    CloseButton = function(opts)
        local safeOpts = opts or {}
        assert(type(safeOpts) == "table", "UI_KIT_CLOSE_BUTTON_TABLE_REQUIRED")
        local placement = safeOpts.placement
        local tone = (placement == "inline") and Tones.CloseInline or Tones.Close
        return withCommon(safeOpts, {
            kind = "button",
            id = safeOpts.id,
            action = safeOpts.action or safeOpts.closeAction or "close",
            tone = tone,
            tooltip = safeOpts.tooltip,
            className = safeOpts.className,
            layoutRefs = { GameUi.Launcher.CloseButton },
            disabled = safeOpts.disabled == true,
        })
    end,
    IconButton = function(opts)
        local safeOpts = opts or {}
        assert(type(safeOpts) == "table", "UI_KIT_ICON_BUTTON_TABLE_REQUIRED")
        local placement = safeOpts.placement or "inline"
        local variant = safeOpts.variant or "custom"
        local tone = Tones.IconInline
        if variant == "close" then
            tone = (placement == "inline") and Tones.CloseInline or Tones.Close
        elseif variant == "minimize" then
            tone = (placement == "inline") and Tones.MinimizeInline or Tones.Minimize
        elseif placement == "top-right" then
            tone = Tones.Icon
        end
        local animCls = safeOpts.animate and Animations[safeOpts.animate] or safeOpts.animate
        local iconVal = safeOpts.icon or (variant == "minimize" and Icons.Minimize or (variant == "close" and Icons.Close or nil))
        local refs = nil
        if variant == "close" or iconVal == Icons.Close then
            refs = { GameUi.Launcher.CloseButton }
        elseif variant == "minimize" or iconVal == Icons.Minimize then
            refs = { GameUi.Launcher.MinimizeButton }
        end
        return withCommon(safeOpts, {
            kind = "button",
            id = safeOpts.id,
            action = safeOpts.action or "click",
            tone = tone,
            icon = iconVal,
            tooltip = safeOpts.tooltip,
            layoutRefs = refs,
            className = iconButtonVariants({
                shape = safeOpts.shape or "round",
                size = safeOpts.size or "md",
                placement = placement,
                className = cx(animCls, safeOpts.className),
            }),
            disabled = safeOpts.disabled == true,
        })
    end,
    MinimizeButton = function(opts)
        local safeOpts = opts or {}
        assert(type(safeOpts) == "table", "UI_KIT_MINIMIZE_BUTTON_TABLE_REQUIRED")
        local placement = safeOpts.placement or "top-right"
        local tone = (placement == "inline") and Tones.MinimizeInline or Tones.Minimize
        return withCommon(safeOpts, {
            kind = "button",
            id = safeOpts.id,
            action = safeOpts.action or "minimize",
            tone = tone,
            icon = safeOpts.icon or Icons.Minimize,
            tooltip = safeOpts.tooltip or "Minimize",
            layoutRefs = { GameUi.Launcher.MinimizeButton },
            className = iconButtonVariants({
                shape = safeOpts.shape or "round",
                size = safeOpts.size or "md",
                placement = placement,
                className = cx(safeOpts.className),
            }),
            disabled = safeOpts.disabled == true,
        })
    end,
    WindowControls = function(opts)
        local safeOpts = opts or {}
        local children = {}
        if safeOpts.minimizable == true then
            table.insert(children, {
                kind = "button",
                id = safeOpts.minimizeId or "window_minimize",
                action = safeOpts.minimizeAction or "minimize",
                tone = Tones.MinimizeInline,
                icon = Icons.Minimize,
                tooltip = safeOpts.minimizeTooltip or "Minimize",
                className = iconButtonVariants({ shape = "round", size = "md", placement = "inline" }),
            })
        end
        if safeOpts.closable ~= false then
            table.insert(children, {
                kind = "button",
                id = safeOpts.closeId or "window_close",
                action = safeOpts.closeAction or "close",
                tone = Tones.CloseInline,
                icon = Icons.Close,
                tooltip = safeOpts.closeTooltip or "Close",
                className = iconButtonVariants({ shape = "round", size = "md", placement = "inline" }),
            })
        end
        if type(safeOpts.children) == "table" then
            for _, ch in ipairs(safeOpts.children) do
                table.insert(children, ch)
            end
        end
        return withCommon(safeOpts, {
            kind = "row",
            id = safeOpts.id,
            tone = Tones.WindowControls,
            className = cx(safeOpts.inline == true and "simoder-window-controls-inline" or nil, safeOpts.className),
            children = children,
        })
    end,
    PaginationDots = function(opts)
        local safeOpts = opts or {}
        assert(type(safeOpts) == "table", "UI_KIT_PAGINATION_DOTS_TABLE_REQUIRED")
        local options = safeOpts.options
        if type(options) ~= "table" then
            options = {}
            local count = tonumber(safeOpts.count) or 0
            for i = 1, count do
                table.insert(options, { value = tostring(i - 1), label = "Slide " .. tostring(i) })
            end
        end
        return withCommon(safeOpts, {
            kind = "row",
            id = safeOpts.id,
            tone = Tones.PaginationDots,
            value = safeOpts.activeIndex ~= nil and tostring(safeOpts.activeIndex) or (safeOpts.value ~= nil and tostring(safeOpts.value) or "0"),
            action = safeOpts.action or "select_slide",
            options = options,
            className = safeOpts.className,
        })
    end,
    Carousel = function(opts)
        local safeOpts = opts or {}
        assert(type(safeOpts) == "table", "UI_KIT_CAROUSEL_TABLE_REQUIRED")
        local slides = safeOpts.slides or safeOpts.children or {}
        local idx = tonumber(safeOpts.activeIndex) or 0
        local luaIdx = idx + 1
        local activeSlide = slides[luaIdx] or slides[1]
        local children = {}
        if activeSlide then
            table.insert(children, activeSlide)
        end
        local options = {}
        for i = 1, #slides do
            table.insert(options, { value = tostring(i - 1), label = "Slide " .. tostring(i) })
        end
        table.insert(children, {
            kind = "row",
            id = safeOpts.dotsId,
            tone = Tones.PaginationDots,
            value = tostring(idx),
            action = safeOpts.action or "select_slide",
            options = options,
        })
        return panelNode({
            id = safeOpts.id,
            label = safeOpts.label,
            className = cx(safeOpts.animate, safeOpts.className),
            children = children,
        })
    end,
    Toggle = function(opts)
        assert(type(opts) == "table", "UI_KIT_TOGGLE_TABLE_REQUIRED")
        return withCommon(opts, {
            kind = "toggle",
            source = opts.source or GameUi.Common.Checkbox,
            id = opts.id,
            label = opts.label,
            action = opts.action,
            tone = opts.tone,
            className = opts.className,
            checked = opts.checked == true,
            disabled = opts.disabled == true,
            children = opts.children,
        })
    end,
    Panel = panelNode,
    Card = panelNode,
    Notice = function(text, tone, selectable)
        return panelNode({
            tone = tone,
            children = { { kind = "text", text = text, tone = tone, selectable = selectable } },
        })
    end,
    ScrollPanel = function(opts)
        local copy = table.clone(opts or {})
        copy.tone = Tones.Scroll
        return panelNode(copy)
    end,
    Input = function(opts)
        assert(type(opts) == "table", "UI_KIT_INPUT_TABLE_REQUIRED")
        return withCommon(opts, {
            kind = "input",
            source = opts.source or GameUi.Common.TextInput,
            id = opts.id,
            label = opts.label,
            value = opts.value,
            placeholder = opts.placeholder,
            action = opts.action,
            tone = opts.tone,
            className = opts.className,
            disabled = opts.disabled == true,
        })
    end,
    Select = selectNode,
    Dropdown = selectNode,
    Slider = function(opts)
        assert(type(opts) == "table", "UI_KIT_SLIDER_TABLE_REQUIRED")
        return withCommon(opts, {
            kind = "slider",
            source = opts.source or GameUi.Common.Slider,
            id = opts.id,
            label = opts.label,
            value = opts.value ~= nil and tostring(opts.value) or nil,
            min = opts.min or 0,
            max = opts.max or 100,
            step = opts.step or 1,
            action = opts.action,
            tone = opts.tone,
            className = opts.className,
            disabled = opts.disabled == true,
        })
    end,
    Checkbox = function(opts)
        assert(type(opts) == "table", "UI_KIT_CHECKBOX_TABLE_REQUIRED")
        return withCommon(opts, {
            kind = "checkbox",
            source = opts.source or GameUi.Common.Checkbox,
            id = opts.id,
            label = opts.label,
            checked = opts.checked == true,
            action = opts.action,
            tone = opts.tone,
            className = opts.className,
            disabled = opts.disabled == true,
        })
    end,
    Tabs = function(opts)
        assert(type(opts) == "table", "UI_KIT_TABS_TABLE_REQUIRED")
        local explicitSource = opts.source
        local resolvedSource = explicitSource
        if resolvedSource == nil then
            resolvedSource = opts.variant == TabVariants.Horizontal and GameUi.Common.HorizontalTab or GameUi.Common.PaletteTab
        end
        local children = table.clone(opts.tabs or opts.children or {})
        local bg = opts.background
        if bg == nil and explicitSource == nil and resolvedSource == GameUi.Common.PaletteTab then
            bg = GameUi.Common.PaletteTabStrip
        end
        if bg ~= nil and bg ~= false then
            assert(type(bg) == "table" and type(bg.source) == "string" and type(bg.instanceId) == "number", "UI_KIT_TABS_BACKGROUND_REQUIRED")
            table.insert(children, { kind = "game_layout", id = "__simoder_tab_background", value = bg.source, label = tostring(bg.instanceId) })
        end
        return withCommon(opts, {
            kind = "tabs",
            source = resolvedSource,
            id = opts.id,
            value = opts.activeTab or opts.value,
            action = opts.action,
            tone = opts.tone or opts.variant,
            className = opts.className,
            children = children,
        })
    end,
    Tab = function(opts)
        assert(type(opts) == "table", "UI_KIT_TAB_TABLE_REQUIRED")
        return withCommon(opts, {
            kind = "tab",
            id = opts.id,
            label = opts.label,
            badge = opts.badge,
            action = opts.action,
            className = opts.className,
            children = opts.children or {},
        })
    end,
    ProgressBar = function(opts)
        assert(type(opts) == "table", "UI_KIT_PROGRESS_TABLE_REQUIRED")
        return withCommon(opts, {
            kind = "progress",
            source = opts.source or GameUi.Common.ProgressBar,
            id = opts.id,
            label = opts.label,
            value = opts.value ~= nil and tostring(opts.value) or "0",
            min = opts.min or 0,
            max = opts.max or 100,
            tone = opts.tone,
            className = opts.className,
        })
    end,
    Row = rowNode,
    Text = function(text, tone, className, selectable)
        local t = { kind = "text", text = text, tone = tone, className = className }
        if selectable == true then t.selectable = true end
        return t
    end,
    Title = function(text, id, className, selectable)
        local t = { kind = "text", id = id, label = text, text = text, tone = Tones.Title, className = className }
        if selectable == true then t.selectable = true end
        return t
    end,
    MutedText = function(text, className, selectable)
        local t = { kind = "text", text = text, tone = Tones.Muted, className = className }
        if selectable == true then t.selectable = true end
        return t
    end,
    CodeBlock = function(code, className)
        return { kind = "text", text = tostring(code or ""), tone = Tones.Code, className = className, selectable = true }
    end,
    Badge = function(label, tone, className)
        if type(label) == "table" then
            return withCommon(label, { kind = "badge", id = label.id, label = label.label or "", tone = label.tone or Tones.Muted, className = label.className })
        end
        return { kind = "badge", label = label, tone = tone or Tones.Muted, className = className }
    end,
    NotificationIndicator = function(opts)
        local safeOpts = type(opts) == "table" and opts or {}
        local lbl = safeOpts.count ~= nil and tostring(safeOpts.count) or safeOpts.label
        return withCommon(safeOpts, {
            kind = "notification_indicator",
            id = safeOpts.id,
            label = lbl,
            source = safeOpts.source,
            tone = safeOpts.tone,
            className = safeOpts.className,
            children = safeOpts.children,
        })
    end,
    Divider = function(className)
        if type(className) == "table" then
            return withCommon(className, { kind = "divider", id = className.id, className = className.className })
        end
        return { kind = "divider", className = className }
    end,
    Keybind = function(opts)
        assert(type(opts) == "table", "UI_KIT_KEYBIND_TABLE_REQUIRED")
        return withCommon(opts, {
            kind = "keybind",
            source = opts.source or GameUi.Common.StandardButton,
            id = opts.id,
            label = opts.label,
            value = opts.value,
            placeholder = opts.placeholder,
            action = opts.action,
            tone = opts.tone,
            className = opts.className,
            disabled = opts.disabled == true,
        })
    end,
    TreeFolder = treeFolderNode,
    TreeItem = treeItemNode,
    NavItem = treeItemNode,
    SplitView = function(opts)
        local safeOpts = opts or {}
        assert(type(safeOpts) == "table", "UI_KIT_SPLIT_VIEW_TABLE_REQUIRED")
        return withCommon(safeOpts, {
            kind = "split_view",
            id = safeOpts.id,
            width = safeOpts.drawerWidth or 280,
            checked = safeOpts.collapsed == true,
            className = safeOpts.className,
            children = {
                panelNode({
                    id = safeOpts.drawerId or "split_drawer",
                    className = "simoder-nav-drawer",
                    children = safeOpts.drawer or {},
                }),
                panelNode({
                    id = safeOpts.contentId or "split_content",
                    className = "simoder-split-content",
                    children = safeOpts.content or {},
                }),
            },
        })
    end,
    PreviewStage = function(opts)
        local safeOpts = opts or {}
        assert(type(safeOpts) == "table", "UI_KIT_PREVIEW_STAGE_TABLE_REQUIRED")
        return withCommon(safeOpts, {
            kind = "preview_stage",
            id = safeOpts.id,
            tone = safeOpts.tone or "light",
            className = safeOpts.className,
            children = safeOpts.children or {},
        })
    end,
    GameLayout = function(opts)
        assert(type(opts) == "table" and type(opts.layout) == "string", "UI_KIT_GAME_LAYOUT_REQUIRED")
        return withCommon(opts, {
            kind = "game_layout",
            id = opts.id,
            value = opts.layout,
            tone = opts.native and "native" or nil,
            label = opts.label,
            badge = opts.badge,
            width = opts.width,
            height = opts.height,
            action = opts.action,
            className = opts.className,
            children = opts.children,
        })
    end,
    Window = function(opts)
        local safeOpts = opts or {}
        assert(type(safeOpts) == "table", "UI_KIT_WINDOW_TABLE_REQUIRED")
        local children = table.clone(safeOpts.children or {})
        if type(safeOpts.footer) == "table" and #safeOpts.footer > 0 then
            table.insert(children, {
                kind = "row",
                id = safeOpts.footerId,
                tone = Tones.Footer,
                children = table.clone(safeOpts.footer),
            })
        end
        return withCommon(safeOpts, {
            kind = "window",
            id = safeOpts.id,
            label = safeOpts.title or safeOpts.label,
            action = safeOpts.closeAction or safeOpts.action,
            closable = safeOpts.closable ~= false,
            minimizable = safeOpts.minimizable == true,
            defaultX = safeOpts.defaultX,
            defaultY = safeOpts.defaultY,
            width = safeOpts.width,
            height = safeOpts.height,
            className = safeOpts.className,
            layoutRefs = (function()
                local refs = {}
                if safeOpts.closable ~= false and (safeOpts.closeAction or safeOpts.action) then
                    table.insert(refs, GameUi.Launcher.CloseButton)
                end
                if safeOpts.minimizable == true then
                    table.insert(refs, GameUi.Launcher.MinimizeButton)
                end
                return #refs > 0 and refs or nil
            end)(),
            children = children,
        })
    end,
    Modal = modalNode,
}

local okCustom, CustomKit = pcall(require, "./custom/init")
if okCustom and type(CustomKit) == "table" then
    UiKit.Custom = CustomKit
end

return table.freeze(UiKit)
