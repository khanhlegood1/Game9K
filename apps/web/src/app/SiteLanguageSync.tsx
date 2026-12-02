"use client";

import { useEffect } from "react";

const labels: Array<[string, string]> = [
  ["PLAY", "CHƠI"],
  ["LEARN", "HỌC"],
  ["ARENA", "ĐẤU TRƯỜNG"],
  ["KINSHIP", "CỘNG ĐỒNG"],
  ["LOYALTY", "THÀNH TÍCH"],
  ["KREATE", "SÁNG TẠO"],
  ["SHOWCASE", "TRƯNG BÀY"],
  ["LAUNCHPAD", "BỆ PHÓNG"],
  ["STUDIO", "NHÀ SÁNG TẠO"],
  ["MY LEARNING", "LỘ TRÌNH CỦA TÔI"],
  ["DASHBOARD", "BẢNG ĐIỀU KHIỂN"],
  ["Browse games", "Khám phá trò chơi"],
  ["View game", "Xem trò chơi"],
  ["Play now", "Chơi ngay"],
  ["Sign in", "Đăng nhập"],
  ["Studio", "Nhà sáng tạo"],
  ["Create a game", "Tạo trò chơi"],
  ["Manage games", "Quản lý trò chơi"],
  ["Playtest Arena", "Đấu trường thử nghiệm"],
  ["Player Loyalty", "Thành tích người chơi"]
];

const enToVi = new Map(labels);
const viToEn = new Map(labels.map(([en, vi]) => [vi, en]));

function translateHeader(language: "vi" | "en") {
  const dictionary = language === "vi" ? enToVi : viToEn;
  const headers = document.querySelectorAll<HTMLElement>("header");

  headers.forEach((header) => {
    if (header.closest(".dashboard-topbar")) return;
    const targets = header.querySelectorAll<HTMLElement>("nav a, nav button, .sign-in, a.button, button.button");
    targets.forEach((target) => {
      if (target.closest("[data-no-translate]")) return;
      target.childNodes.forEach((child) => {
        if (child.nodeType !== Node.TEXT_NODE) return;
        const original = child.nodeValue ?? "";
        const trimmed = original.trim();
        const translated = dictionary.get(trimmed);
        if (translated) child.nodeValue = original.replace(trimmed, translated);
      });
      const ariaLabel = target.getAttribute("aria-label");
      if (ariaLabel) {
        const translated = dictionary.get(ariaLabel);
        if (translated) target.setAttribute("aria-label", translated);
      }
    });
  });
}

export default function SiteLanguageSync() {
  useEffect(() => {
    let language: "vi" | "en" = "vi";
    try {
      const saved = window.localStorage.getItem("game9k-language");
      if (saved === "vi" || saved === "en") language = saved;
    } catch {
      // Keep Vietnamese as the default if browser storage is unavailable.
    }

    const apply = (next: "vi" | "en") => {
      language = next;
      document.documentElement.lang = next;
      translateHeader(next);
    };

    apply(language);
    const observer = new MutationObserver(() => translateHeader(language));
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });

    const onLanguageChange = (event: Event) => {
      const next = (event as CustomEvent<"vi" | "en">).detail;
      if (next === "vi" || next === "en") apply(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === "game9k-language" && (event.newValue === "vi" || event.newValue === "en")) {
        apply(event.newValue);
      }
    };

    window.addEventListener("game9k-language-change", onLanguageChange);
    window.addEventListener("storage", onStorage);
    return () => {
      observer.disconnect();
      window.removeEventListener("game9k-language-change", onLanguageChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return null;
}
