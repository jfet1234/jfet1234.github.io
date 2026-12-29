/*
 * 工具中心共用主題切換。請在 <head> 以一般（非 defer）方式載入，避免頁面先閃一下淺色。
 * 選擇存在 localStorage 的 tools_hub_theme：light、dark，或不存（跟隨系統）。
 * 實際套用的主題寫在 <html data-theme="light|dark">，變更時發出 toolshub:themechange 事件。
 */
(function () {
    const KEY = "tools_hub_theme";
    const query = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const root = document.documentElement;

    function preference() {
        try {
            const value = localStorage.getItem(KEY);
            return value === "light" || value === "dark" ? value : "system";
        } catch {
            return "system";
        }
    }

    function resolve(pref) {
        if (pref === "light" || pref === "dark") {
            return pref;
        }
        return query && query.matches ? "dark" : "light";
    }

    function updateMeta() {
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            const color = getComputedStyle(root).getPropertyValue("--hub-bg").trim();
            if (color) {
                meta.setAttribute("content", color);
            }
        }
    }

    function apply() {
        const theme = resolve(preference());
        const changed = root.dataset.theme !== theme;
        root.dataset.theme = theme;
        updateMeta();
        if (changed) {
            window.dispatchEvent(new CustomEvent("toolshub:themechange", { detail: { theme, preference: preference() } }));
        }
        syncButtons();
    }

    function set(pref) {
        try {
            if (pref === "light" || pref === "dark") {
                localStorage.setItem(KEY, pref);
            } else {
                localStorage.removeItem(KEY);
            }
        } catch { /* 無法儲存時仍套用到這一頁。 */ }
        const theme = resolve(pref);
        const changed = root.dataset.theme !== theme;
        root.dataset.theme = theme;
        updateMeta();
        if (changed) {
            window.dispatchEvent(new CustomEvent("toolshub:themechange", { detail: { theme, preference: pref } }));
        }
        syncButtons(pref);
    }

    // 每按一次就在淺色與深色之間切換；切到和系統相同的主題時，改回跟隨系統。
    function toggle() {
        const next = root.dataset.theme === "dark" ? "light" : "dark";
        set(next === resolve("system") ? "system" : next);
    }

    function label() {
        return root.dataset.theme === "dark" ? "切換淺色" : "切換深色";
    }

    // 頁面上帶有 data-theme-toggle 的按鈕會自動接上切換與文字。
    function syncButtons(pref = preference()) {
        const note = pref === "system" ? "目前跟隨系統" : `目前固定為${pref === "dark" ? "深色" : "淺色"}`;
        document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
            const text = button.querySelector("[data-theme-label]") || button;
            text.textContent = label();
            button.setAttribute("title", `${note}，點一下${label()}`);
            button.dataset.themePreference = pref;
        });
    }

    function bindButtons() {
        document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
            if (button.dataset.themeBound) {
                return;
            }
            button.dataset.themeBound = "true";
            button.addEventListener("click", toggle);
        });
        syncButtons();
    }

    if (query) {
        query.addEventListener("change", () => {
            if (preference() === "system") {
                apply();
            }
        });
    }

    // 其他分頁改了主題時同步。
    window.addEventListener("storage", (event) => {
        if (event.key === KEY || event.key === null) {
            apply();
        }
    });

    window.ToolsHubTheme = {
        get: () => root.dataset.theme,
        preference,
        set,
        toggle,
        bindButtons,
        color: (name) => getComputedStyle(root).getPropertyValue(name).trim()
    };

    root.dataset.theme = resolve(preference());
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => {
            updateMeta();
            bindButtons();
        });
    } else {
        updateMeta();
        bindButtons();
    }
}());
