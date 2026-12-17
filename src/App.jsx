import React, { useState, useEffect, useRef, useCallback } from "react";
import ReactDOM from "react-dom";
import AdminLayout from "./components/AdminLayout";
import Dashboard from "./components/Dashboard";
import TemplateCatalog from "./components/TemplateCatalog";
import LetterFormBuilder from "./components/LetterFormBuilder";
import LetterList from "./components/LetterList";
import ApproverInbox, {
  canUserApproveLetter,
} from "./components/ApproverInbox";
import AdminTemplateManager from "./components/AdminTemplateManager";
import BranchMaster from "./components/BranchMaster";
import UserMaster from "./components/UserMaster";
import LetterDocumentView from "./components/LetterDocumentView";
import LoginForm from "./components/LoginForm";
import MobileLayout from "./mobile/MobileLayout";
import PwaInstallPrompt from "./components/PwaInstallPrompt";
import GpsTracker from "./components/GpsTracker";
import PublicLetterVerifier from "./components/PublicLetterVerifier";
import {
  initializeStorage,
  syncWithDatabase,
  getCurrentUser,
  setCurrentUser as saveSessionUser,
  clearCurrentUser,
  getLetters,
  getTemplates,
  BLANK_TEMPLATE,
  getBranches,
  getLetterById,
  getAuditLogs,
  approveLetter,
  rejectLetter,
  requestRevisionLetter,
  updateLetterApprovalNotes,
  canUserEditLetter,
} from "./services/storage";
import { Copy } from "lucide-react";
import { api } from "./services/api";
import { notify } from "./utils/alert";
import { isCrmOrIt, isDirekturUser } from "./utils";

const detectMobileDevice = () => {
  if (typeof window === "undefined") return false;
  if (navigator.userAgentData?.mobile) return true;
  const ua = navigator.userAgent || "";
  const isMobileUA =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|HarmonyOS|MiuiBrowser|SamsungBrowser|HeyTapBrowser|VivoBrowser|OppoBrowser|HuaweiBrowser|UCBrowser/i.test(
      ua,
    );
  const isCoarseNoHover = Boolean(
    window.matchMedia &&
    window.matchMedia("(pointer: coarse) and (hover: none)").matches,
  );
  const hasFinePointer = Boolean(
    window.matchMedia && window.matchMedia("(pointer: fine)").matches,
  );
  const isSmallTouchScreen =
    (navigator.maxTouchPoints || 0) > 0 &&
    !hasFinePointer &&
    Math.min(window.screen?.width || 9999, window.screen?.height || 9999) <=
      820;
  return (
    isMobileUA ||
    isCoarseNoHover ||
    isSmallTouchScreen ||
    window.innerWidth < 768
  );
};

const detectPwaInstalled = () => {
  if (typeof window === "undefined") return false;
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)").matches ||
    window.matchMedia?.("(display-mode: minimal-ui)").matches ||
    window.navigator.standalone === true ||
    document.referrer.includes("android-app://");
  return (
    isStandalone || localStorage.getItem("suratajuan_pwa_installed") === "1"
  );
};

export default function App() {
  const getInitialMenu = () => {
    const user = getCurrentUser();
    const path = window.location.pathname
      .replace(/^\//, "")
      .toLowerCase()
      .split("/")[0];
    const hash = window.location.hash
      .replace(/^#\/?/, "")
      .toLowerCase()
      .split("?")[0];
    const searchParams = new URLSearchParams(window.location.search);
    if (
      path === "verify" ||
      hash === "verify" ||
      searchParams.has("verify") ||
      (searchParams.has("id") && !searchParams.has("view"))
    ) {
      return "verify";
    }
    if (path === "gps" || hash === "gps") {
      return "gps";
    }
    if (isDirekturUser(user)) {
      if (
        !hash ||
        hash === "dashboard" ||
        hash === "templates" ||
        hash === "builder"
      ) {
        return "letters";
      }
      return hash;
    }
    if (hash && hash !== "dashboard") return hash;
    const saved = localStorage.getItem("suratajuan_active_menu");
    if (saved && saved !== "dashboard") return saved;
    return "letters";
  };

  const [currentUser, setCurrentUser] = useState(() => getCurrentUser());
  const [isBooting, setIsBooting] = useState(() => !getCurrentUser());
  const [ssoLoading, setSsoLoading] = useState(() => {
    if (typeof window === "undefined") return false;
    const sp = new URLSearchParams(window.location.search);
    return Boolean(sp.get("sso"));
  });
  const [activeMenu, setActiveMenuState] = useState(getInitialMenu);
  const [letters, setLetters] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [branches, setBranches] = useState([]);

  // Auto-detect device: HP -> Mobile, PC -> Desktop (abaikan sisa cache view_mode lama)
  const tempDesktopForBuilderRef = useRef(false);
  const [isMobileMode, setIsMobileMode] = useState(() => detectMobileDevice());

  const switchToMobile = () => {
    tempDesktopForBuilderRef.current = false;
    localStorage.removeItem("suratajuan_view_mode");
    setIsMobileMode(true);
  };

  const switchToDesktop = (temporaryForBuilder = false) => {
    tempDesktopForBuilderRef.current = Boolean(temporaryForBuilder);
    localStorage.removeItem("suratajuan_view_mode");
    setIsMobileMode(false);
  };

  // Selection states
  const [selectedTemplateForNew, setSelectedTemplateForNew] = useState(null);
  const [editingLetter, setEditingLetter] = useState(null);
  const [previewingLetter, setPreviewingLetter] = useState(null);
  const [directPrintLetter, setDirectPrintLetter] = useState(null);
  const [isPreparingPrint, setIsPreparingPrint] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [isPwaInstalled, setIsPwaInstalled] = useState(() =>
    detectPwaInstalled(),
  );
  const printTimeoutRef = useRef(null);

  const handleDirectPrint = (ltr) => {
    if (!ltr) return;
    setIsPreparingPrint(true);
    setDirectPrintLetter(ltr);
  };

  const handleReadyToPrint = useCallback(() => {
    if (!directPrintLetter) return;
    if (printTimeoutRef.current) clearTimeout(printTimeoutRef.current);

    setTimeout(() => {
      document.body.classList.add("direct-printing-active");
      setIsPreparingPrint(false);
      window.print();
      setTimeout(() => {
        document.body.classList.remove("direct-printing-active");
        setDirectPrintLetter(null);
      }, 500);
    }, 120);
  }, [directPrintLetter]);

  useEffect(() => {
    if (directPrintLetter) {
      printTimeoutRef.current = setTimeout(() => {
        handleReadyToPrint();
      }, 10000);
      return () => {
        if (printTimeoutRef.current) clearTimeout(printTimeoutRef.current);
      };
    }
  }, [directPrintLetter, handleReadyToPrint]);

  const setActiveMenu = (menu) => {
    setActiveMenuState(menu);
    if (menu === "gps") {
      try {
        if (window.location.pathname !== "/gps") {
          window.history.pushState({}, "", "/gps");
        }
      } catch (e) {}
      window.location.hash = "#gps";
    } else {
      window.location.hash = `#${menu}`;
      try {
        if (window.location.pathname === "/gps") {
          window.history.pushState({}, "", "/");
        }
      } catch (e) {}
    }
    localStorage.setItem("suratajuan_active_menu", menu);
    if (
      menu === "templates" ||
      menu === "admin-templates" ||
      menu === "builder"
    ) {
      syncWithDatabase().catch(() => {});
    }
  };

  const clearViewParamFromUrl = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const sp = new URLSearchParams(window.location.search);
      let changed = false;
      if (sp.has("view")) {
        sp.delete("view");
        changed = true;
      }
      let newHash = window.location.hash || "";
      if (newHash.includes("view=")) {
        const [hashBase, hashQuery] = newHash.split("?");
        const hsp = new URLSearchParams(hashQuery || "");
        if (hsp.has("view")) {
          hsp.delete("view");
          const qs = hsp.toString();
          newHash = qs ? `${hashBase}?${qs}` : hashBase;
          changed = true;
        }
      }
      if (changed) {
        const cleanSearch = sp.toString() ? `?${sp.toString()}` : "";
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${cleanSearch}${newHash}`,
        );
      }
    } catch {}
  }, []);

  const closePreviewLetter = useCallback(() => {
    setPreviewingLetter(null);
    clearViewParamFromUrl();
  }, [clearViewParamFromUrl]);

  // Sinkronkan mode tampilan otomatis sesuai device (HP = Mobile, PC = Desktop)
  useEffect(() => {
    localStorage.removeItem("suratajuan_view_mode");
    const syncDeviceMode = () => {
      if (tempDesktopForBuilderRef.current) return;
      setIsMobileMode(detectMobileDevice());
    };
    syncDeviceMode();
    window.addEventListener("resize", syncDeviceMode);
    return () => window.removeEventListener("resize", syncDeviceMode);
  }, []);

  // Kembalikan ke mode device asli setelah selesai/keluar dari builder jika sebelumnya dibuka dari HP
  useEffect(() => {
    if (activeMenu !== "builder" && tempDesktopForBuilderRef.current) {
      tempDesktopForBuilderRef.current = false;
      setIsMobileMode(detectMobileDevice());
    }
  }, [activeMenu]);

  // Sinkronkan status install PWA (sembunyikan tombol install jika sudah terpasang di HP/PC)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const checkStandalone = () =>
      window.matchMedia?.("(display-mode: standalone)").matches ||
      window.matchMedia?.("(display-mode: window-controls-overlay)").matches ||
      window.matchMedia?.("(display-mode: minimal-ui)").matches ||
      window.navigator.standalone === true ||
      document.referrer.includes("android-app://");

    if (checkStandalone()) {
      localStorage.setItem("suratajuan_pwa_installed", "1");
      setIsPwaInstalled(true);
    }

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.getInstalledRelatedApps === "function"
    ) {
      navigator
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            localStorage.setItem("suratajuan_pwa_installed", "1");
            setIsPwaInstalled(true);
          }
        })
        .catch(() => {});
    }

    const handleAppInstalled = () => {
      localStorage.setItem("suratajuan_pwa_installed", "1");
      setIsPwaInstalled(true);
      setShowInstallModal(false);
    };

    const handleBeforeInstallPrompt = () => {
      if (!checkStandalone()) {
        localStorage.removeItem("suratajuan_pwa_installed");
        setIsPwaInstalled(false);
      }
    };

    const standaloneQuery = window.matchMedia?.("(display-mode: standalone)");
    const handleDisplayModeChange = () => {
      if (checkStandalone()) {
        localStorage.setItem("suratajuan_pwa_installed", "1");
        setIsPwaInstalled(true);
      }
    };

    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    standaloneQuery?.addEventListener?.("change", handleDisplayModeChange);

    return () => {
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      standaloneQuery?.removeEventListener?.("change", handleDisplayModeChange);
    };
  }, []);

  // Tangani SSO auto-login dari Portal (?sso=...)
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const ssoToken = sp.get("sso");
    if (!ssoToken) return;

    let active = true;
    const runSso = async () => {
      try {
        const res = await api.ssoLogin(ssoToken);
        sp.delete("sso");
        const cleanSearch = sp.toString() ? `?${sp.toString()}` : "";
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${cleanSearch}${window.location.hash || ""}`,
        );

        if (!active) return;
        if (res.success && res.data && res.token) {
          saveSessionUser(res.data, res.token);
          setCurrentUser(res.data);
          refreshAll();
        } else {
          notify.warning("SSO Gagal", res.message || "Silakan login manual.");
        }
      } catch {
        if (active) {
          notify.warning(
            "SSO Gagal",
            "Gagal terhubung ke server untuk auto-login.",
          );
        }
      } finally {
        if (active) setSsoLoading(false);
      }
    };
    runSso();
    return () => {
      active = false;
    };
  }, []);

  // Initialize storage once & listen to hash & auth changes
  useEffect(() => {
    initializeStorage()
      .catch(() => {})
      .finally(() => {
        refreshAll();
        setIsBooting(false);
        checkViewParam();
      });
    refreshAll();

    const handleAuthChange = () => {
      setCurrentUser(getCurrentUser());
      refreshAll();
      syncWithDatabase().catch(() => {});
    };

    const checkViewParam = () => {
      const urlParams = new URLSearchParams(window.location.search);
      let viewId = urlParams.get("view");
      if (!viewId && window.location.hash.includes("view=")) {
        const hashQuery = window.location.hash.split("?")[1];
        if (hashQuery) {
          const hashParams = new URLSearchParams(hashQuery);
          viewId = hashParams.get("view");
        }
      }
      if (viewId) {
        const all = getLetters();
        const target = all.find((l) => l.id === viewId);
        if (target) {
          setPreviewingLetter(target);
        }
      }
    };

    const handleHashChange = () => {
      const path = window.location.pathname
        .replace(/^\//, "")
        .toLowerCase()
        .split("/")[0];
      const rawHash = window.location.hash.replace(/^#\/?/, "");
      const cleanHash = rawHash.split("?")[0];
      const searchParams = new URLSearchParams(window.location.search);
      if (
        path === "verify" ||
        cleanHash === "verify" ||
        searchParams.has("verify")
      ) {
        setActiveMenuState("verify");
      } else if (path === "gps" || cleanHash === "gps") {
        setActiveMenuState("gps");
      } else if (cleanHash && cleanHash !== activeMenu) {
        setActiveMenuState(cleanHash);
      }
      if (
        cleanHash === "templates" ||
        cleanHash === "admin-templates" ||
        cleanHash === "builder"
      ) {
        syncWithDatabase().catch(() => {});
      }
      checkViewParam();
    };

    const handleTemplatesChange = () => {
      setTemplates(getTemplates());
    };

    const handleBranchesChange = () => {
      setBranches(getBranches());
    };

    const handleLettersChange = () => {
      setLetters(getLetters());
      checkViewParam();
    };

    // Tangani PWA Link Capturing (launchQueue API) saat link dibuka ke aplikasi terpasang
    if ("launchQueue" in window && window.launchQueue?.setConsumer) {
      window.launchQueue.setConsumer((launchParams) => {
        if (launchParams?.targetURL) {
          try {
            const parsed = new URL(launchParams.targetURL);
            const targetId = parsed.searchParams.get("view");
            if (targetId) {
              const target = getLetters().find((l) => l.id === targetId);
              if (target) setPreviewingLetter(target);
            }
          } catch {}
        }
      });
    }

    // Periksa parameter view saat pertama kali dimuat
    setTimeout(checkViewParam, 500);

    // Set initial hash if missing
    if (!window.location.hash) {
      window.location.hash = `#${activeMenu}`;
    }

    // Auto-sync berkala dari API database agar revisi/ACC realtime (khusus data surat saja)
    const pollInterval = setInterval(() => {
      syncWithDatabase({ lettersOnly: true }).catch(() => {});
    }, 10000);

    const handleFocus = () => {
      syncWithDatabase({ lettersOnly: true }).catch(() => {});
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("auth_change", handleAuthChange);
    window.addEventListener("hashchange", handleHashChange);
    window.addEventListener("templates_change", handleTemplatesChange);
    window.addEventListener("branches_change", handleBranchesChange);
    window.addEventListener("letters_change", handleLettersChange);
    return () => {
      clearInterval(pollInterval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("auth_change", handleAuthChange);
      window.removeEventListener("hashchange", handleHashChange);
      window.removeEventListener("templates_change", handleTemplatesChange);
      window.removeEventListener("branches_change", handleBranchesChange);
      window.removeEventListener("letters_change", handleLettersChange);
    };
  }, []);

  const refreshAll = () => {
    const user = getCurrentUser();
    setCurrentUser(user);
    setLetters(getLetters());
    setTemplates(getTemplates());
    setBranches(getBranches());
  };

  // Direktur tidak ada menu Dashboard maupun Buat Surat Ajuan
  useEffect(() => {
    if (isDirekturUser(currentUser)) {
      if (
        activeMenu === "dashboard" ||
        activeMenu === "templates" ||
        activeMenu === "builder"
      ) {
        setActiveMenu("letters");
      }
    }
  }, [currentUser, activeMenu]);

  // Auto-restore builder state if user refreshes page while on #builder
  useEffect(() => {
    if (
      activeMenu === "builder" &&
      !selectedTemplateForNew &&
      templates.length > 0
    ) {
      const savedTplId = localStorage.getItem(
        "suratajuan_active_builder_template_id",
      );
      const savedLetterId = localStorage.getItem(
        "suratajuan_active_builder_letter_id",
      );

      let tpl = templates.find((t) => t.id === savedTplId);
      if (!tpl && savedTplId === "custom_blank") {
        tpl = BLANK_TEMPLATE;
      }
      if (!tpl && savedTplId) {
        tpl = templates.find(
          (t) => t.code === savedTplId || t.name === savedTplId,
        );
      }
      if (!tpl) {
        tpl = templates[0] || BLANK_TEMPLATE; // fallback
      }

      if (tpl) {
        setSelectedTemplateForNew(tpl);
        if (savedLetterId) {
          const allLetters = getLetters();
          const ltr = allLetters.find((l) => l.id === savedLetterId);
          if (ltr) setEditingLetter(ltr);
        }
      } else {
        setActiveMenu("templates");
      }
    }
  }, [activeMenu, templates, selectedTemplateForNew]);

  const handleStartNewLetter = (template) => {
    setSelectedTemplateForNew(template);
    setEditingLetter(null);
    if (template?.id) {
      localStorage.setItem(
        "suratajuan_active_builder_template_id",
        template.id,
      );
    }
    localStorage.removeItem("suratajuan_active_builder_letter_id");
    setActiveMenu("builder");
  };

  const handleEditLetter = (letter) => {
    if (!canUserEditLetter(letter, currentUser)) {
      notify.warning(
        "Akses Ditolak",
        "Hanya pemohon yang mengajukan surat yang dapat mengedit dokumen ini.",
      );
      return;
    }
    const tpl =
      templates.find((t) => t.id === letter.templateId) ||
      templates.find(
        (t) => t.name === letter.templateName || t.code === letter.templateCode,
      ) ||
      templates[0];
    if (tpl) {
      setSelectedTemplateForNew(tpl);
      setEditingLetter(letter);
      if (tpl.id) {
        localStorage.setItem("suratajuan_active_builder_template_id", tpl.id);
      }
      if (letter.id) {
        localStorage.setItem("suratajuan_active_builder_letter_id", letter.id);
      }
      setActiveMenu("builder");
    }
  };

  const handleDuplicateLetter = (sourceLetter) => {
    if (!sourceLetter) return;

    let tpl =
      templates.find((t) => t.id === sourceLetter.templateId) ||
      templates.find(
        (t) =>
          t.name === sourceLetter.templateName ||
          t.code === sourceLetter.templateCode,
      );

    if (!tpl) {
      if (
        sourceLetter.templateId === "custom_blank" ||
        sourceLetter.templateCode === "MANDIRI"
      ) {
        tpl = BLANK_TEMPLATE;
      } else {
        tpl = templates[0] || BLANK_TEMPLATE;
      }
    }

    // Reset nomor surat lama di teks isi surat menjadi {{nomor_surat}} agar otomatis terisi nomor baru
    let duplicateContent = sourceLetter.content || "";
    if (
      sourceLetter.letterNumber &&
      duplicateContent.includes(sourceLetter.letterNumber)
    ) {
      duplicateContent = duplicateContent.replaceAll(
        sourceLetter.letterNumber,
        "{{nomor_surat}}",
      );
    }

    // Ambil raw approval steps dari surat sumber agar pejabat penyetuju tidak hilang saat diajukan ulang
    const rawSteps =
      (Array.isArray(sourceLetter.allApprovalSteps) &&
      sourceLetter.allApprovalSteps.length > 0
        ? sourceLetter.allApprovalSteps
        : null) ||
      (Array.isArray(sourceLetter.fieldValues?.allApprovalSteps) &&
      sourceLetter.fieldValues.allApprovalSteps.length > 0
        ? sourceLetter.fieldValues.allApprovalSteps
        : null) ||
      (Array.isArray(sourceLetter.approvalHistory) &&
      sourceLetter.approvalHistory.length > 0
        ? sourceLetter.approvalHistory
        : null) ||
      (Array.isArray(tpl?.approvalSteps) && tpl.approvalSteps.length > 0
        ? tpl.approvalSteps
        : null);

    const duplicatedApprovalSteps = rawSteps
      ? rawSteps.map((s, idx) => ({
          step: idx + 1,
          approverRole:
            s.approverRole || s.title || `Persetujuan Tahap ${idx + 1}`,
          title: s.title || s.approverRole || `Persetujuan Tahap ${idx + 1}`,
          kodeJabatan: s.kodeJabatan || null,
          specificUserId: s.specificUserId
            ? String(s.specificUserId)
            : s.userId
              ? String(s.userId)
              : null,
          specificUserName: s.specificUserName || s.approverName || null,
          approverName: s.approverName || s.specificUserName || null,
          assignmentType:
            s.assignmentType ||
            (s.specificUserId || s.userId ? "user" : "role"),
          maxAmount: s.maxAmount !== undefined ? s.maxAmount : null,
          status: "pending",
          date: null,
          signature: null,
          notes: "",
          rejectionReason: null,
        }))
      : null;

    const duplicatedLetter = {
      ...sourceLetter,
      id: null,
      letterNumber: "",
      status: "draft",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      userId: currentUser?.id || sourceLetter.userId,
      userName: currentUser?.name || sourceLetter.userName,
      branchId: currentUser?.branchId || sourceLetter.branchId,
      branchName: currentUser?.branchName || sourceLetter.branchName,
      approvalHistory: duplicatedApprovalSteps,
      allApprovalSteps: duplicatedApprovalSteps,
      currentStep: 1,
      submitterSignature: null,
      knownBySignature: null,
      knownByStatus: "pending",
      comments: [],
      attachments: Array.isArray(sourceLetter.attachments)
        ? [...sourceLetter.attachments]
        : [],
      fieldValues: {
        ...(sourceLetter.fieldValues || {}),
        allApprovalSteps: duplicatedApprovalSteps,
        submitterSignature: null,
        knownBySignature: null,
      },
      content: duplicateContent,
      isDuplicate: true,
      duplicatedFromNumber: sourceLetter.letterNumber || "",
    };

    setSelectedTemplateForNew(tpl);
    setEditingLetter(duplicatedLetter);
    setPreviewingLetter(null);
    if (tpl.id) {
      localStorage.setItem("suratajuan_active_builder_template_id", tpl.id);
    }
    localStorage.removeItem("suratajuan_active_builder_letter_id");
    setActiveMenu("builder");
    notify.info(
      "Ajukan Ulang Surat",
      `Format dan isi surat ${sourceLetter.letterNumber || ""} berhasil dimuat. Silakan sesuaikan data lalu kirim ajuan.`,
    );
  };

  const handleLetterSavedOrSubmitted = (savedLetter) => {
    localStorage.removeItem("suratajuan_active_builder_template_id");
    localStorage.removeItem("suratajuan_active_builder_letter_id");
    refreshAll();
    setSelectedTemplateForNew(null);
    setEditingLetter(null);
    setActiveMenu("letters");
  };

  const handleOpenLetterById = (letterId) => {
    const ltr = getLetterById(letterId);
    if (ltr) {
      setPreviewingLetter(ltr);
    }
  };

  if (activeMenu === "verify") {
    return (
      <PublicLetterVerifier
        onGoToApp={() => {
          setActiveMenu("letters");
          window.location.hash = "#letters";
          window.location.search = "";
        }}
      />
    );
  }

  if (ssoLoading || (isBooting && !currentUser)) {
    return (
      <div className="min-h-screen bg-[#070d1e] text-white flex flex-col items-center justify-center p-6 gap-3">
        <div className="w-10 h-10 border-4 border-emerald-400 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-bold tracking-wide text-slate-200">
          {ssoLoading
            ? "Menghubungkan akun dari Portal..."
            : "Memuat data pengguna..."}
        </p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginForm
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          refreshAll();
        }}
      />
    );
  }

  const pendingCount = letters.filter((l) =>
    canUserApproveLetter(l, currentUser),
  ).length;

  // Render Mobile Layout jika dalam mode mobile
  if (isMobileMode) {
    return (
      <>
        <MobileLayout
          currentUser={currentUser}
          letters={letters}
          branches={branches}
          externalPreviewLetter={previewingLetter}
          onCloseExternalPreview={closePreviewLetter}
          onLogout={() => {
            clearCurrentUser();
            setCurrentUser(null);
          }}
          onSwitchToDesktop={() => switchToDesktop(false)}
          onSwitchUser={(user) => {
            setCurrentUser(user);
            refreshAll();
          }}
          onApproveLetter={(id, note, sig) => {
            const updated = approveLetter(id, note, sig);
            if (updated) {
              refreshAll();
              notify.success(
                "Surat Disetujui!",
                "Surat berhasil disetujui & diverifikasi sah.",
              );
            }
          }}
          onRejectLetter={(id, reason) => {
            const updated = rejectLetter(id, reason);
            if (updated) {
              refreshAll();
              notify.warning("Surat Ditolak", "Surat telah ditolak.");
            }
          }}
          onRequestRevision={(id, note) => {
            const updated = requestRevisionLetter(id, note);
            if (updated) {
              refreshAll();
              notify.warning(
                "Minta Revisi",
                "Surat dikembalikan untuk revisi.",
              );
            }
          }}
          onUpdateNotes={(id, idx, note) => {
            const updated = updateLetterApprovalNotes(id, idx, note);
            if (updated) {
              refreshAll();
              notify.success(
                "Catatan Diperbarui",
                "Catatan persetujuan berhasil diperbarui.",
              );
            }
          }}
          onOpenInstall={
            isPwaInstalled ? undefined : () => setShowInstallModal(true)
          }
          onDuplicateLetter={(ltr) => {
            switchToDesktop(true);
            handleDuplicateLetter(ltr);
          }}
        />

        {/* Banner / Modal Pasang Aplikasi PWA */}
        <PwaInstallPrompt
          forceOpen={showInstallModal}
          isInstalled={isPwaInstalled}
          onCloseModal={() => setShowInstallModal(false)}
        />
      </>
    );
  }

  return (
    <>
      <AdminLayout
        activeMenu={activeMenu}
        letters={letters}
        onSwitchToMobile={switchToMobile}
        onMenuChange={(menu) => {
          setSelectedTemplateForNew(null);
          setEditingLetter(null);
          if (menu === "templates" || menu === "dashboard") {
            setTemplates(getTemplates());
          }
          setActiveMenu(menu);
        }}
        pendingCount={pendingCount}
        onOpenLetterById={handleOpenLetterById}
        onOpenInstall={
          isPwaInstalled ? undefined : () => setShowInstallModal(true)
        }
        onLogout={() => {
          clearCurrentUser();
          setCurrentUser(null);
        }}
      >
        {/* Dynamic Views */}
        {activeMenu === "dashboard" && (
          <Dashboard
            user={currentUser}
            letters={letters}
            templates={templates}
            branches={branches}
            onNavigate={(menu) => setActiveMenu(menu)}
            onOpenLetter={(ltr) => setPreviewingLetter(ltr)}
          />
        )}

        {activeMenu === "templates" && (
          <TemplateCatalog
            templates={templates}
            onSelectTemplate={handleStartNewLetter}
          />
        )}

        {activeMenu === "builder" &&
          (selectedTemplateForNew ? (
            <LetterFormBuilder
              key={
                editingLetter
                  ? editingLetter.id ||
                    (editingLetter.isDuplicate
                      ? `dup-${editingLetter.duplicatedFromNumber}-${editingLetter.createdAt}`
                      : "edit-letter")
                  : selectedTemplateForNew.id || "new-template"
              }
              template={selectedTemplateForNew}
              initialLetter={editingLetter}
              onSaved={handleLetterSavedOrSubmitted}
              onCancel={() => {
                localStorage.removeItem(
                  "suratajuan_active_builder_template_id",
                );
                localStorage.removeItem("suratajuan_active_builder_letter_id");
                setSelectedTemplateForNew(null);
                setEditingLetter(null);
                setActiveMenu("templates");
              }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200/90 p-8 text-center max-w-md mx-auto my-12 shadow-sm space-y-3">
              <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <span className="animate-spin text-lg">⏳</span>
              </div>
              <p className="text-xs font-bold text-slate-700">
                Memuat formulir pengajuan...
              </p>
              <p className="text-[11px] text-slate-400">
                Jika tidak berpindah otomatis, klik tombol di bawah:
              </p>
              <button
                onClick={() => setActiveMenu("templates")}
                className="px-3.5 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold"
              >
                Pilih Template Surat
              </button>
            </div>
          ))}

        {activeMenu === "letters" && (
          <LetterList
            letters={letters}
            currentUser={currentUser}
            branches={branches}
            templates={templates}
            onOpenLetter={(ltr) => setPreviewingLetter(ltr)}
            onEditLetter={handleEditLetter}
            onDuplicateLetter={handleDuplicateLetter}
            onDirectPrint={handleDirectPrint}
          />
        )}

        {activeMenu === "inbox" && (
          <LetterList
            letters={letters}
            currentUser={currentUser}
            branches={branches}
            templates={templates}
            isInboxView={true}
            onOpenLetter={(ltr) => setPreviewingLetter(ltr)}
            onEditLetter={handleEditLetter}
            onDuplicateLetter={handleDuplicateLetter}
            onDirectPrint={handleDirectPrint}
          />
        )}

        {activeMenu === "approvals" && (
          <LetterList
            letters={letters}
            currentUser={currentUser}
            branches={branches}
            templates={templates}
            initialStatusFilter="pending"
            onOpenLetter={(ltr) => setPreviewingLetter(ltr)}
            onEditLetter={handleEditLetter}
            onDuplicateLetter={handleDuplicateLetter}
            onDirectPrint={handleDirectPrint}
          />
        )}

        {activeMenu === "admin_templates" &&
          (isCrmOrIt(currentUser) ? (
            <AdminTemplateManager
              onSelectTemplateForLetter={handleStartNewLetter}
            />
          ) : (
            <Dashboard
              currentUser={currentUser}
              letters={letters}
              templates={templates}
              onNavigate={(m) => handleMenuChange(m)}
              onOpenLetter={(ltr) => setPreviewingLetter(ltr)}
            />
          ))}

        {activeMenu === "branches" &&
          (isCrmOrIt(currentUser) ? (
            <BranchMaster />
          ) : (
            <Dashboard
              currentUser={currentUser}
              letters={letters}
              templates={templates}
              onNavigate={(m) => handleMenuChange(m)}
              onOpenLetter={(ltr) => setPreviewingLetter(ltr)}
            />
          ))}

        {activeMenu === "gps" && (
          <GpsTracker onBack={() => setActiveMenu("letters")} />
        )}

        {/* Standalone Letter Modal View (for viewing anywhere) */}
        {previewingLetter && (
          <div className="print-modal-backdrop fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:p-0 print:m-0 print:bg-white print:static print:overflow-visible">
            <div className="print-modal-content bg-white rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:shadow-none print:border-none print:rounded-none print:overflow-visible">
              <div className="no-print p-3 bg-[#0b132b] text-white flex justify-between items-center text-xs">
                <span className="font-semibold tracking-wide">
                  Pratinjau Resmi: {previewingLetter.letterNumber}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleDirectPrint(previewingLetter);
                    }}
                    className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs active:scale-95"
                    title="Cetak langsung dokumen resmi"
                  >
                    <span>🖨 Cetak</span>
                  </button>
                  <button
                    onClick={closePreviewLetter}
                    className="text-slate-300 hover:text-white px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-semibold"
                  >
                    ✕ Tutup
                  </button>
                </div>
              </div>
              <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-slate-100 print:p-0 print:m-0 print:bg-white print:overflow-visible">
                <LetterDocumentView
                  letter={previewingLetter}
                  auditLogs={getAuditLogs(previewingLetter.id)}
                  onClose={closePreviewLetter}
                  onEdit={(ltr) => {
                    closePreviewLetter();
                    handleEditLetter(ltr);
                  }}
                  onDuplicate={(ltr) => {
                    closePreviewLetter();
                    handleDuplicateLetter(ltr);
                  }}
                />
              </div>
              {/* Modal Footer: Action Bar di Bawah */}
              <div className="no-print p-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 font-medium">Status:</span>
                  <strong
                    className={`uppercase font-bold px-2.5 py-1 rounded-md text-xs border transition ${
                      previewingLetter.status === "approved"
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                        : previewingLetter.status === "rejected"
                          ? "bg-rose-600 text-white border-rose-600"
                          : previewingLetter.status === "revision"
                            ? "bg-amber-500 text-white border-amber-500"
                            : "bg-indigo-50 text-indigo-700 border-indigo-200"
                    }`}
                  >
                    {previewingLetter.status === "approved"
                      ? "APPROVED"
                      : previewingLetter.status}
                  </strong>
                </div>

                <div className="flex items-center gap-2">
                  {/* Tombol Ajukan Ulang / Gunakan Teks & Template Ini */}
                  <button
                    type="button"
                    onClick={() => {
                      const ltr = previewingLetter;
                      handleDuplicateLetter(ltr);
                    }}
                    className="px-3 py-1.5 text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-1.5 active:scale-95"
                    title="Gunakan teks dan format surat ini untuk mengajukan surat baru (bisa diedit)"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Gunakan Lagi (Ajukan Serupa)</span>
                  </button>

                  {canUserEditLetter(previewingLetter, currentUser) && (
                    <button
                      onClick={() => {
                        const ltr = previewingLetter;
                        closePreviewLetter();
                        handleEditLetter(ltr);
                      }}
                      className="px-3 py-1.5 text-white bg-amber-600 hover:bg-amber-500 rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-1"
                      title="Edit isi surat"
                    >
                      Edit Dokumen
                    </button>
                  )}

                  <button
                    onClick={closePreviewLetter}
                    className="px-4 py-1.5 text-white bg-slate-900 hover:bg-slate-800 rounded-lg text-xs font-bold transition"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </AdminLayout>

      {/* Direct Print Portal: Terpasang di luar #root (di #print-mount-point) agar tidak ada modal & halaman 1 tidak kosong */}
      {directPrintLetter &&
        typeof document !== "undefined" &&
        document.getElementById("print-mount-point") &&
        ReactDOM.createPortal(
          <div
            id="direct-print-portal"
            style={{ background: "#fff", width: "100%" }}
          >
            <LetterDocumentView
              letter={directPrintLetter}
              auditLogs={getAuditLogs(directPrintLetter.id)}
              hideTopBar={true}
              isBuilderPreview={false}
              onReadyToPrint={handleReadyToPrint}
            />
          </div>,
          document.getElementById("print-mount-point"),
        )}

      {/* Indikator Menyiapkan Berkas Cetak */}
      {isPreparingPrint && (
        <div className="no-print fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-3 border border-slate-200 text-center max-w-sm animate-fadeIn">
            <div className="w-9 h-9 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <div>
              <h4 className="font-bold text-slate-800 text-sm">
                Menyiapkan Dokumen
              </h4>
              <p className="text-xs text-slate-500 mt-1">
                Merender lembar dokumen &amp; lampiran PDF...
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Banner / Modal Pasang Aplikasi PWA */}
      <PwaInstallPrompt
        forceOpen={showInstallModal}
        isInstalled={isPwaInstalled}
        onCloseModal={() => setShowInstallModal(false)}
      />
    </>
  );
}
