"use client";

import { Children, cloneElement, isValidElement, type ReactNode } from "react";
import { translateUiText } from "./locale";
import { useLocale } from "./providers";

function localizeNode(node: ReactNode, locale: "zh-Hant" | "en-US"): ReactNode {
  if (typeof node === "string") return translateUiText(node, locale);
  if (!isValidElement(node)) return node;

  const props = node.props as Record<string, unknown>;
  if (props.translate === "no") return node;

  const nextProps: Record<string, unknown> = {};
  for (const property of ["aria-label", "title", "placeholder"] as const) {
    const value = props[property];
    if (typeof value === "string") nextProps[property] = translateUiText(value, locale);
  }

  if (props.children === undefined) return cloneElement(node, nextProps);
  const children = Children.map(props.children as ReactNode, (child) => localizeNode(child, locale));
  return cloneElement(node, nextProps, children);
}

export function LocaleBoundary({ children }: { children: ReactNode }) {
  const { locale } = useLocale();
  return <>{localizeNode(children, locale)}</>;
}
