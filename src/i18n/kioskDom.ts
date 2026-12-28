import { onBeforeUnmount, onMounted, watch, type Ref } from "vue";
import { translateKioskText, type KioskLocale } from "./kiosk";

const TEXT_ATTRIBUTES = ["placeholder", "aria-label", "title"] as const;
const HAS_CHINESE = /[\u4e00-\u9fff]/;

/**
 * Translate the rendered kiosk DOM between Chinese and English without
 * duplicating every template string. Original Chinese text/attributes are kept
 * per node so switching back restores them; a MutationObserver handles
 * reactivity-created text (counts, selected clinician, statuses).
 */
export function useKioskDomTranslation(
  root: Ref<HTMLElement | null>,
  locale: Ref<KioskLocale>,
) {
  const textOriginals = new WeakMap<Node, string>();
  const attributeOriginals = new WeakMap<Element, Map<string, string>>();
  let observer: MutationObserver | null = null;

  function translateText(node: Text) {
    const current = node.nodeValue ?? "";
    if (!HAS_CHINESE.test(current)) {
      return;
    }
    textOriginals.set(node, current);
    const translated = translateKioskText(current);
    if (translated !== current) {
      node.nodeValue = translated;
    }
  }

  function translateAttributes(element: Element) {
    for (const attribute of TEXT_ATTRIBUTES) {
      const value = element.getAttribute(attribute);
      if (!value || !HAS_CHINESE.test(value)) {
        continue;
      }
      let originals = attributeOriginals.get(element);
      if (!originals) {
        originals = new Map<string, string>();
        attributeOriginals.set(element, originals);
      }
      originals.set(attribute, value);
      const translated = translateKioskText(value);
      if (translated !== value) {
        element.setAttribute(attribute, translated);
      }
    }
  }

  function translateTree(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      translateText(node as Text);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return;
    }
    translateAttributes(node as Element);
    for (const child of Array.from(node.childNodes)) {
      translateTree(child);
    }
  }

  function restoreTree(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const original = textOriginals.get(node);
      if (original !== undefined) {
        node.nodeValue = original;
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return;
    }
    const originals = attributeOriginals.get(node as Element);
    if (originals) {
      for (const [attribute, value] of originals) {
        (node as Element).setAttribute(attribute, value);
      }
    }
    for (const child of Array.from(node.childNodes)) {
      restoreTree(child);
    }
  }

  function apply() {
    if (!root.value) {
      return;
    }
    if (locale.value === "en") {
      translateTree(root.value);
    } else {
      restoreTree(root.value);
    }
  }

  watch(locale, apply);

  onMounted(() => {
    if (root.value) {
      observer = new MutationObserver(() => {
        if (locale.value !== "en" || !root.value) {
          return;
        }
        translateTree(root.value);
      });
      observer.observe(root.value, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    }
    apply();
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
  });
}