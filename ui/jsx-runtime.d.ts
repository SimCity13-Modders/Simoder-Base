export type UiNodeKind =
    | "button"
    | "panel"
    | "modal"
    | "row"
    | "text"
    | "badge"
    | "toggle"
    | "divider"
    | "input"
    | "select"
    | "slider"
    | "checkbox"
    | "tabs"
    | "tab"
    | "progress"
    | "keybind"
    | "window"
    | "hud_dock"
    | "toolbar_button"
    | "icon"
    | "notification_indicator"
    | "game_layout"
    | "custom_round_button"
    | "custom_icon_button"
    | "custom_button"
    | "custom_window_controls"
    | "custom_app_bar"
    | "app_bar"
    | "custom_combo_box"
    | "combo_box"
    | "custom_slider"
    | "custom_progress"
    | "custom_progress_bar"
    | "custom_notification_indicator"
    | "custom_pagination_dots"
    | "custom_carousel"
    | "tree_table"
    | "custom_tree_table"
    | "tree_table_row"
    | "accordion"
    | "custom_accordion"
    | "accordion_item"
    | "launcher_shell"
    | "app_shell";

export type UiStyle = Record<string, string | number | undefined>;

export type ClassValue =
    | string
    | number
    | boolean
    | null
    | undefined
    | Record<string, boolean | null | undefined>
    | ClassValue[];

export type UiTone =
    | "default"
    | "primary"
    | "warning"
    | "danger"
    | "muted"
    | "title"
    | "footer"
    | "scroll"
    | "close"
    | "close-inline";

export type CloseButtonPlacement = "top-right" | "inline";

export interface UiSelectOption {
    value: string;
    label: string;
}

export interface UiNode {
    kind: UiNodeKind;
    id?: string;
    label?: string;
    text?: string;
    badge?: string;
    action?: string;
    tone?: UiTone | string;
    checked?: boolean;
    disabled?: boolean;
    value?: string;
    /** @summary Original game control resource used by compatible widgets. */
    source?: string;
    placeholder?: string;
    min?: number;
    max?: number;
    step?: number;
    tooltip?: string;
    icon?: string;
    closable?: boolean;
    minimizable?: boolean;
    defaultX?: number;
    defaultY?: number;
    width?: number;
    height?: number;
    /** @summary Native control anchor carried to the game UI host. */
    anchor?: { target: number; placement: "after"; gap: number; align: "center" };
    visible?: boolean;
    className?: string;
    style?: UiStyle;
    options?: UiSelectOption[];
    children?: UiNode[];
}

export type UiChild = UiNode | string | number | boolean | null | undefined;
export type UiChildren = UiChild | UiChildren[];

export declare const Tones: Readonly<{
    Default: "default";
    Primary: "primary";
    Warning: "warning";
    Danger: "danger";
    Muted: "muted";
    Title: "title";
    Footer: "footer";
    Scroll: "scroll";
    Close: "close";
    CloseInline: "close-inline";
}>;

export declare const NativeClasses: Readonly<{
    Backdrop: "Progress_Back";
    PanelBackground: "Panel_Background";
    PanelFlatBottom: "Panel_flatFill_Bottom";
    PanelHeader: "Panel_Header";
    HeaderBg: "FE_Header_BG";
    RecessedTile: "Browse_Tile_Recessed_SharpCorners";
    InsetFrame: "FE_Inset_Frame_Transparent";
    RolloverRecessed: "Rollover_Recessed";
    RolloverText: "Rollover_TextBackground";
    Divider: "HUD_Palette_Divider";
    TabBar: "FE-MainPanelNavContainer";
    PaletteTabBar: "Palette_tab";
    PaletteTabText: "textNavBarHeaderBold";
    TabButton: "Tab_Button_Horizonal_Gradient";
    TabButtonActive: "Tab_Btm_Normal_Rounded";
    Button: "cButton cButtonNormal";
    HeaderTitle: "Header_20_Center_Upper";
    SectionTitle: "Header_12_Center_Upper";
    ButtonLabel: "Head_11_CR_Vmid_UC";
    BodyText: "Body_12_Left";
}>;

export declare const Fragment: "__simoder_fragment__";

export interface CommonProps {
    id?: string;
    className?: string;
    tone?: UiTone | string;
    style?: UiStyle;
    visible?: boolean;
    isVisible?: boolean;
}

export interface ModalProps extends CommonProps {
    title?: string;
    label?: string;
    closeAction?: string;
    action?: string;
    onClose?: () => void;
    footerId?: string;
    footer?: UiChildren;
    children?: UiChildren;
    selectable?: boolean;
}

export interface PanelProps extends CommonProps {
    label?: string;
    text?: string;
    children?: UiChildren;
    selectable?: boolean;
}

export interface ButtonProps extends CommonProps {
    label?: string;
    badge?: string;
    action?: string;
    onClick?: () => void;
    tooltip?: string;
    disabled?: boolean;
    children?: UiChildren;
    /** @summary Original game control reference. */
    source?: string;
    copyText?: string;
    /** @summary Per-instance native control sizing. */
    appearance?: { height?: number; sizing?: "uniform" };
    /** @summary Position relative to an existing game control. */
    anchor?: { target: number; placement: "after"; gap: number; align: "center" };
}

/** @summary Stable identifiers for original SimCity controls. */
export declare const GameUi: Readonly<{
    MainMenu: Readonly<{ PlayButton: "0x4C4E6600#237051648" }>;
    Launcher: Readonly<{ ViewUpdates: 242330041; CloseButton: "0xC3969E96#245250668"; MinimizeButton: "0xC3969E96#245250678" }>;
    Common: Readonly<{
        StandardButton: "0x17A4BA99#241725112";
        MenuButton: "Layouts/GlobalUI2.js#212665064";
        ConfirmButton: "0x0BDF6A39#250014816";
        DangerButton: "0x0BDF6A39#250014817";
        CloseButton: "Layouts/GlobalUI/CloseButton.js#240419369";
        InfoButton: "Layouts/GlobalUI/InfoButton.js";
        CategoryButton: "Layouts/Palette/CategoryButtonWithIcon2.js";
        ToggleButton: "Layouts/GlobalUI/toggleButton.js";
        TextInput: "0x3C432A3C#226152775";
        Dropdown: "Layouts/GlobalUI/SettingsDropdown.js";
        Slider: "Layouts/GlobalUI/SettingsSlider.js";
        Checkbox: "Layouts/GlobalUI/SettingsCheckbox.js";
        ProgressBar: "Layouts/Region/ProgressBar_horizontal.js";
        HorizontalTab: "0x14AB4FC4#242222015";
        PaletteTab: "0xBA64B338#204051110";
        PaletteTabStrip: Readonly<{ source: "0xE99FFF56"; instanceId: 5 }>;
        TreeFolder: "0x99664CD5#240602255";
        TreeItem: "0x21B0EFBC#246360711";
    }>;
}>;

/** @summary Props for the reusable native-styled `<CloseButton />` abstraction. */
export interface CloseButtonProps {
    id?: string;
    action?: string;
    closeAction?: string;
    onClick?: () => void;
    onClose?: () => void;
    placement?: CloseButtonPlacement;
    tooltip?: string;
    disabled?: boolean;
    className?: string;
}

export interface ToggleProps extends CommonProps {
    label: string;
    action?: string;
    onChange?: (next: string) => void;
    checked?: boolean;
    disabled?: boolean;
}

export interface InputProps extends CommonProps {
    /** @summary Original game text input control to instantiate. */
    source?: string;
    label?: string;
    value?: string;
    placeholder?: string;
    action?: string;
    onChange?: (next: string) => void;
    disabled?: boolean;
}

export interface KeybindProps extends CommonProps {
    /** @summary Original game button control used for key capture. */
    source?: string;
    label?: string;
    value?: string;
    placeholder?: string;
    action?: string;
    onCapture?: (chord: string) => void;
    disabled?: boolean;
}

export interface SelectProps extends CommonProps {
    label?: string;
    value?: string;
    options: UiSelectOption[];
    action?: string;
    onChange?: (next: string) => void;
    disabled?: boolean;
}

export interface SliderProps extends CommonProps {
    label?: string;
    value?: number | string;
    min?: number;
    max?: number;
    step?: number;
    action?: string;
    onChange?: (next: string) => void;
    disabled?: boolean;
}

export interface CheckboxProps extends CommonProps {
    label?: string;
    checked?: boolean;
    action?: string;
    onChange?: (next: string) => void;
    disabled?: boolean;
}

export type TabVariant = "palette" | "horizontal";

export declare const TabVariants: Readonly<{
    Palette: "palette";
    Horizontal: "horizontal";
}>;

export interface TabsProps extends CommonProps {
    /** @summary Original game tab control used for each tab. */
    source?: string;
    /** @summary Original game layout and local instance for the tab strip background. */
    background?: { source: string; instanceId: number };
    activeTab?: string;
    value?: string;
    variant?: TabVariant;
    action?: string;
    onTabChange?: (tabId: string) => void;
    tabs?: UiNode[];
    children?: UiChildren;
}

export interface TabProps {
    id: string;
    label: string;
    badge?: string;
    action?: string;
    onClick?: () => void;
    className?: string;
    children?: UiChildren;
}

export interface ProgressBarProps extends CommonProps {
    label?: string;
    value?: number | string;
    min?: number;
    max?: number;
}

export interface TextProps extends CommonProps {
    text?: string;
    label?: string;
    children?: string | number;
    selectable?: boolean;
}

export interface BadgeProps extends CommonProps {
    label?: string;
    children?: string | number;
}

export declare function joinClassNames(...parts: Array<string | undefined | null | false>): string | undefined;
export declare function normalizeChildren(children: UiChildren): UiNode[];
export declare function jsx(type: unknown, props?: Record<string, unknown>, key?: string | number): UiNode;
export declare const jsxs: typeof jsx;
export declare const jsxDEV: typeof jsx;

export declare const Views: Readonly<{
    Launcher: "launcher.menu";
    MainMenu: "main.menu";
    IngameHud: "ingame.hud";
    IngameOptions: "ingame.options";
    Any: "*";
}>;

export declare const Slots: Readonly<{
    MenuActions: "menu.actions";
    RegionActions: "region.actions";
    ModalOverlay: "modal.overlay";
    HudTop: "hud.top";
    HudDock: "hud.dock";
    HudWindows: "hud.windows";
}>;

export interface WindowProps extends CommonProps {
    title?: string;
    label?: string;
    closeAction?: string;
    action?: string;
    onClose?: () => void;
    closable?: boolean;
    minimizable?: boolean;
    defaultX?: number;
    defaultY?: number;
    width?: number;
    height?: number;
    footerId?: string;
    footer?: UiChildren;
    children?: UiChildren;
}

export interface HudDockProps extends CommonProps {
    label?: string;
    children?: UiChildren;
}

export interface ToolbarButtonProps extends CommonProps {
    label?: string;
    badge?: string;
    icon?: string;
    tooltip?: string;
    active?: boolean;
    checked?: boolean;
    disabled?: boolean;
    action?: string;
    onClick?: () => void;
}

export interface IconProps extends CommonProps {
    src?: string;
    icon?: string;
    size?: number;
    width?: number;
    height?: number;
    tooltip?: string;
}

export interface ViewStateContext {
    state<T>(initialValue: T): [() => T, (next: T | ((prev: T) => T)) => void];
    invalidate(): void;
}

export interface MountedView {
    rerender(): void;
    dispose(): void;
}

export declare function Window(props: WindowProps): UiNode;
export declare function HudDock(props: HudDockProps): UiNode;
export declare function ToolbarButton(props: ToolbarButtonProps): UiNode;
export declare function Tooltip(props: TextProps): UiNode;
export declare function Icon(props: IconProps): UiNode;
export declare function mountView(
    uiApi: unknown,
    descriptor: {
        patchId: string;
        view: string;
        slot?: string;
        op?: string;
        target?: string;
        priority?: number;
    },
    renderFn: (ctx: ViewStateContext) => UiNode
): MountedView;

export declare function Modal(props: ModalProps): UiNode;
export declare function Panel(props: PanelProps): UiNode;
export declare const Card: typeof Panel;
export declare function ScrollPanel(props: PanelProps): UiNode;
export declare function Notice(props: PanelProps): UiNode;
export declare function Row(props: { id?: string; tone?: UiTone | string; className?: string; children?: UiChildren }): UiNode;
export declare function Button(props: ButtonProps): UiNode;
export declare function StandardButton(props: ButtonProps): UiNode;
export declare function MenuButton(props: ButtonProps): UiNode;
export declare function ConfirmButton(props: ButtonProps): UiNode;
export declare function PrimaryButton(props: ButtonProps): UiNode;
export declare function WarningButton(props: ButtonProps): UiNode;
export declare function DangerButton(props: ButtonProps): UiNode;
export declare function PlayButton(props: ButtonProps): UiNode;
export declare function InfoButton(props: ButtonProps): UiNode;
export declare function CloseButton(props?: CloseButtonProps): UiNode;

export interface IconButtonProps {
    id?: string;
    action?: string;
    onClick?: () => void;
    variant?: "close" | "minimize" | "custom";
    icon?: string;
    shape?: "round" | "square";
    size?: "sm" | "md" | "lg";
    placement?: CloseButtonPlacement;
    animate?: string;
    tooltip?: string;
    className?: ClassValue;
    disabled?: boolean;
}
export declare const Icons: Readonly<Record<string, string>>;
export declare const Animations: Readonly<Record<string, string>>;
export declare function cx(...inputs: ClassValue[]): string | undefined;
export declare function cva<V extends Record<string, Record<string, ClassValue>>>(
    base?: ClassValue,
    config?: { variants?: V; defaultVariants?: { [K in keyof V]?: keyof V[K] } }
): (props?: { [K in keyof V]?: keyof V[K] | null } & { className?: ClassValue }) => string | undefined;
export declare function IconButton(props?: IconButtonProps): UiNode;
export declare function MinimizeButton(props?: IconButtonProps): UiNode;
export declare function WindowControls(props?: {
    id?: string;
    inline?: boolean;
    minimizable?: boolean;
    closable?: boolean;
    minimizeId?: string;
    closeId?: string;
    minimizeAction?: string;
    closeAction?: string;
    onMinimize?: () => void;
    onClose?: () => void;
    minimizeTooltip?: string;
    closeTooltip?: string;
    className?: ClassValue;
    children?: UiChildren;
}): UiNode;
export declare function PaginationDots(props?: {
    id?: string;
    count?: number;
    activeIndex?: number;
    value?: string | number;
    options?: Array<{ value: string; label?: string }>;
    action?: string;
    onChange?: (val: string) => void;
    className?: ClassValue;
}): UiNode;
export declare function Carousel(props?: {
    id?: string;
    label?: string;
    dotsId?: string;
    activeIndex?: number;
    slides?: UiNode[];
    children?: UiChildren;
    action?: string;
    onChange?: (val: string) => void;
    animate?: string;
    className?: ClassValue;
}): UiNode;
export declare function Toggle(props: ToggleProps): UiNode;
export declare function Input(props: InputProps): UiNode;
export declare function Keybind(props: KeybindProps): UiNode;
export declare function Select(props: SelectProps): UiNode;
export declare const Dropdown: typeof Select;
export declare function Slider(props: SliderProps): UiNode;
export declare function Checkbox(props: CheckboxProps): UiNode;
export declare function Tabs(props: TabsProps): UiNode;
export declare function Tab(props: TabProps): UiNode;
export declare function ProgressBar(props: ProgressBarProps): UiNode;
export declare function Text(props: TextProps): UiNode;
export declare function Title(props: TextProps): UiNode;
export declare function MutedText(props: TextProps): UiNode;
export declare function CodeBlock(props: { id?: string; code?: string; text?: string; children?: string; className?: string; style?: UiStyle }): UiNode;

export interface TreeFolderProps extends CommonProps {
    label: string;
    badge?: string;
    source?: string;
    expanded?: boolean;
    depth?: number;
    action?: string;
    onClick?: () => void;
    children?: UiChildren;
}

export interface TreeItemProps extends CommonProps {
    label: string;
    badge?: string;
    tooltip?: string;
    source?: string;
    active?: boolean;
    checked?: boolean;
    disabled?: boolean;
    depth?: number;
    expanded?: boolean;
    action?: string;
    expandAction?: string;
    onClick?: () => void;
    children?: UiChildren;
}

export declare function TreeFolder(props: TreeFolderProps): UiNode;
export declare function TreeItem(props: TreeItemProps): UiNode;
export declare const NavItem: typeof TreeItem;
export declare function SplitView(props: {
    id?: string;
    drawerWidth?: number;
    collapsed?: boolean;
    drawerId?: string;
    contentId?: string;
    className?: string;
    drawer?: UiChildren;
    content?: UiChildren;
}): UiNode;
export declare function PreviewStage(props: {
    id?: string;
    tone?: "light" | "dark" | "contrast";
    className?: string;
    children?: UiChildren;
}): UiNode;
/** @summary Simoder-owned custom counter badge. An explicit source requests a game control. */
export interface NotificationIndicatorProps extends CommonProps {
    count?: number | string;
    label?: string;
    source?: string;
    width?: number;
    height?: number;
    children?: UiChildren;
}

export declare function Badge(props: BadgeProps): UiNode;
export declare function NotificationIndicator(props?: NotificationIndicatorProps): UiNode;
export declare function Divider(props?: { id?: string; className?: string; style?: UiStyle; visible?: boolean; isVisible?: boolean }): UiNode;
export declare const Drawable: Readonly<{
    Css: (states: string[]) => { kind: "css"; states: string[] };
    NineSlice: (states: string[], borderWidth?: number) => { kind: "nine_slice"; states: string[]; borderWidth?: number };
    Image: (states: string[]) => { kind: "image"; states: string[] };
}>;
export declare function GameLayout(props: {
    id?: string;
    layout: string;
    native?: boolean;
    label?: string;
    badge?: string;
    width?: number;
    height?: number;
    action?: string;
    className?: ClassValue;
    style?: UiStyle;
    visible?: boolean;
    isVisible?: boolean;
    children?: UiChildren;
}): UiNode;

export interface CustomRoundButtonProps extends CommonProps {
    icon?: string | null;
    shape?: "round" | "square";
    size?: "sm" | "md" | "lg";
    placement?: CloseButtonPlacement;
    selected?: boolean;
    checked?: boolean;
    disabled?: boolean;
    tooltip?: string;
    nativeMaximize?: boolean;
    action?: string;
    onClick?: () => void;
    children?: UiChildren;
}

export interface CustomButtonProps extends ButtonProps {
    variant?: "standard" | "confirm" | "primary" | "danger" | "play";
    icon?: string;
    selected?: boolean;
    checked?: boolean;
}

export interface CustomWindowControlsProps extends CommonProps {
    inline?: boolean;
    minimizable?: boolean;
    maximizable?: boolean;
    maximized?: boolean;
    nativeMaximize?: boolean;
    closable?: boolean;
    buttonSize?: number;
    minimizeId?: string;
    minimizeAction?: string;
    minimizeTooltip?: string;
    onMinimize?: () => void;
    maximizeId?: string;
    maximizeAction?: string;
    maximizeTooltip?: string;
    restoreTooltip?: string;
    onMaximize?: () => void;
    closeId?: string;
    closeAction?: string;
    closeTooltip?: string;
    onClose?: () => void;
    children?: UiChildren;
}

export interface CustomAppBarProps extends CustomWindowControlsProps {
    title?: string;
    label?: string;
    dragTarget?: string;
    titleId?: string;
    windowControls?: UiNode;
    toolbar?: UiNode[];
    children?: UiChildren;
}

export interface TreeTableColumn {
    key: string;
    label: string;
    width?: number | string;
    align?: "left" | "center" | "right";
}

export interface TreeTableRowProps extends CommonProps {
    label: string;
    badge?: string;
    icon?: string;
    tooltip?: string;
    cells?: Array<string | number | UiNode>;
    expanded?: boolean;
    expandable?: boolean;
    active?: boolean;
    selected?: boolean;
    selectable?: boolean;
    disabled?: boolean;
    action?: string;
    expandAction?: string;
    onClick?: () => void;
    children?: UiChildren;
}

export interface TreeTableProps extends CommonProps {
    label?: string;
    columns?: Array<string | TreeTableColumn>;
    rows?: UiNode[];
    selectedId?: string;
    value?: string;
    showHeader?: boolean;
    maxHeight?: number;
    action?: string;
    expandAction?: string;
    onChange?: (id: string) => void;
    children?: UiChildren;
}

export interface AccordionItemProps extends CommonProps {
    label?: string;
    title?: string;
    badge?: string;
    icon?: string;
    expanded?: boolean;
    defaultExpanded?: boolean;
    disabled?: boolean;
    action?: string;
    onClick?: () => void;
    children?: UiChildren;
}

export interface AccordionProps extends CommonProps {
    multiple?: boolean;
    value?: string;
    expandedIds?: string[];
    action?: string;
    onChange?: (val: string) => void;
    items?: UiNode[];
    children?: UiChildren;
}

export declare const Custom: Readonly<{
    RoundButton: (props?: CustomRoundButtonProps) => UiNode;
    IconButton: (props?: CustomRoundButtonProps) => UiNode;
    CloseButton: (props?: CustomRoundButtonProps & { closeAction?: string; onClose?: () => void }) => UiNode;
    MinimizeButton: (props?: CustomRoundButtonProps) => UiNode;
    Button: (props: CustomButtonProps) => UiNode;
    StandardButton: (props: CustomButtonProps) => UiNode;
    ConfirmButton: (props: CustomButtonProps) => UiNode;
    PrimaryButton: (props: CustomButtonProps) => UiNode;
    DangerButton: (props: CustomButtonProps) => UiNode;
    PlayButton: (props: CustomButtonProps) => UiNode;
    WindowControls: (props?: CustomWindowControlsProps) => UiNode;
    AppBar: (props: CustomAppBarProps) => UiNode;
    LauncherShell: (props: CommonProps & { appBar?: UiNode; children?: UiChildren }) => UiNode;
    AppShell: (props: CommonProps & { appBar?: UiNode; children?: UiChildren }) => UiNode;
    ComboBox: (props: SelectProps & { placeholder?: string; tooltip?: string }) => UiNode;
    Slider: (props: SliderProps) => UiNode;
    Keybind: (props: KeybindProps) => UiNode;
    ProgressBar: (props: ProgressBarProps) => UiNode;
    NotificationIndicator: (props?: NotificationIndicatorProps) => UiNode;
    PaginationDots: (props?: { id?: string; count?: number; activeIndex?: number; value?: string | number; dotSize?: number; options?: UiSelectOption[]; action?: string; onChange?: (v: string) => void; className?: ClassValue }) => UiNode;
    Carousel: (props?: { id?: string; label?: string; dotsId?: string; activeIndex?: number; dotSize?: number; slides?: UiNode[]; children?: UiChildren; action?: string; onChange?: (v: string) => void; className?: ClassValue }) => UiNode;
    Tabs: (props: TabsProps) => UiNode;
    PaletteTabs: (props: TabsProps) => UiNode;
    TreeTable: (props: TreeTableProps) => UiNode;
    TreeTableRow: (props: TreeTableRowProps) => UiNode;
    Accordion: (props: AccordionProps) => UiNode;
    AccordionItem: (props: AccordionItemProps) => UiNode;
}>;

export namespace JSX {
    export type Element = UiNode;
    export interface ElementChildrenAttribute {
        children: {};
    }
    export interface IntrinsicElements {
        button: ButtonProps;
        panel: PanelProps;
        modal: ModalProps;
        row: { id?: string; tone?: UiTone | string; className?: string; children?: UiChildren };
        text: TextProps;
        badge: BadgeProps;
        notification_indicator: NotificationIndicatorProps;
        toggle: ToggleProps;
        divider: { id?: string; className?: string };
        input: InputProps;
        select: SelectProps;
        slider: SliderProps;
        checkbox: CheckboxProps;
        tabs: TabsProps;
        tab: TabProps;
        progress: ProgressBarProps;
        keybind: KeybindProps;
    }
}
