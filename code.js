"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
function getNumericWeight(styleString) {
    const s = styleString.toLowerCase();
    if (s.includes('thin') || s.includes('hairline'))
        return 100;
    if (s.includes('extra light') || s.includes('ultralight') || s.includes('extralight'))
        return 200;
    if (s.includes('light'))
        return 300;
    if (s.includes('medium'))
        return 500;
    if (s.includes('semibold') || s.includes('semi bold') || s.includes('demi'))
        return 600;
    if (s.includes('extrabold') || s.includes('extra bold') || s.includes('ultrabold'))
        return 800;
    if (s.includes('bold'))
        return 700;
    if (s.includes('black') || s.includes('heavy'))
        return 900;
    return 400;
}
function runPlugin() {
    return __awaiter(this, void 0, void 0, function* () {
        const selection = figma.currentPage.selection;
        if (selection.length === 0) {
            figma.closePlugin('Please select a frame or text elements to scan.');
            return;
        }
        const localStyles = figma.getLocalTextStyles();
        if (localStyles.length === 0) {
            figma.closePlugin('No local text styles found in this document.');
            return;
        }
        const styleGroups = new Map();
        for (const style of localStyles) {
            const fontName = style.fontName;
            const family = fontName.family;
            const weight = getNumericWeight(fontName.style);
            const isItalic = fontName.style.toLowerCase().includes('italic');
            if (!styleGroups.has(family)) {
                styleGroups.set(family, []);
            }
            styleGroups.get(family).push({ weight, isItalic, size: style.fontSize, id: style.id });
        }
        const textNodes = [];
        for (const node of selection) {
            if (node.type === 'TEXT') {
                textNodes.push(node);
            }
            else if ('findAll' in node) {
                const nestedText = node.findAll((n) => n.type === 'TEXT');
                textNodes.push(...nestedText);
            }
        }
        if (textNodes.length === 0) {
            figma.closePlugin('No text layers found in your selection.');
            return;
        }
        // --- SAFE UNIQUE FONT COLLECTION ---
        const uniqueFonts = new Map();
        for (const node of textNodes) {
            if (node.hasMissingFont || node.fontName === figma.mixed) {
                continue;
            }
            const fontName = node.fontName;
            uniqueFonts.set(`${fontName.family}|${fontName.style}`, fontName);
        }
        // --- SAFE BATCH LOADING ---
        for (const font of uniqueFonts.values()) {
            try {
                yield figma.loadFontAsync(font);
            }
            catch (error) {
                console.warn(`Skipping font that could not be loaded: ${font.family} ${font.style}`);
            }
        }
        let styleMatchCount = 0;
        let hugCount = 0;
        // --- SAFE PROCESSING LOOP ---
        for (const node of textNodes) {
            if (node.hasMissingFont || node.fontName === figma.mixed)
                continue;
            try {
                const fontName = node.fontName;
                // --- NEW: HUG CONTENTS LOGIC ---
                let appliedHug = false;
                const parent = node.parent;
                // If inside an Auto Layout, set horizontal and vertical sizing to HUG
                if (parent && parent.layoutMode && parent.layoutMode !== 'NONE') {
                    if (node.layoutSizingHorizontal !== 'HUG') {
                        node.layoutSizingHorizontal = 'HUG';
                        appliedHug = true;
                    }
                    if (node.layoutSizingVertical !== 'HUG') {
                        node.layoutSizingVertical = 'HUG';
                        appliedHug = true;
                    }
                }
                // Set the text box to "Auto Width and Height" (Hug Contents)
                if (node.textAutoResize !== 'WIDTH_AND_HEIGHT') {
                    node.textAutoResize = 'WIDTH_AND_HEIGHT';
                    appliedHug = true;
                }
                if (appliedHug)
                    hugCount++;
                // --- MATCHING LOGIC ---
                if (node.fontSize !== figma.mixed) {
                    const currentSize = node.fontSize;
                    const currentWeight = getNumericWeight(fontName.style);
                    const currentIsItalic = fontName.style.toLowerCase().includes('italic');
                    if (styleGroups.has(fontName.family)) {
                        const availableStyles = styleGroups.get(fontName.family);
                        let bestScore = Infinity;
                        for (const style of availableStyles) {
                            const score = Math.abs(style.weight - currentWeight) + (style.isItalic !== currentIsItalic ? 1000 : 0);
                            if (score < bestScore) {
                                bestScore = score;
                            }
                        }
                        const closestWeightStyles = availableStyles.filter(style => {
                            const score = Math.abs(style.weight - currentWeight) + (style.isItalic !== currentIsItalic ? 1000 : 0);
                            return score === bestScore;
                        });
                        closestWeightStyles.sort((a, b) => a.size - b.size);
                        const targetStyle = closestWeightStyles.find(style => style.size >= currentSize);
                        if (targetStyle) {
                            if (node.textStyleId !== targetStyle.id) {
                                node.textStyleId = targetStyle.id;
                                styleMatchCount++;
                            }
                        }
                    }
                }
            }
            catch (error) {
                console.warn('Failed to modify a text node, skipping...', error);
            }
        }
        figma.closePlugin(`Success! Set ${hugCount} layers to Hug and applied ${styleMatchCount} matched styles.`);
    });
}
runPlugin();
