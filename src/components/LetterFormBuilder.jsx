import React, { useState, useEffect } from "react";
import {
  FileText,
  ArrowRight,
  ArrowLeft,
  Save,
  Send,
  Eye,
  Plus,
  Trash2,
  Calculator,
  Building,
  User,
  Sparkles,
  Paperclip,
  UserCheck,
  Users,
  Image as ImageIcon,
  Sliders,
  Layout,
  RotateCcw,
  Maximize2,
  Minimize2,
  CheckCircle2,
  X,
  ChevronDown,
  ChevronUp,
  Search,
  Check,
  ShieldCheck,
  Info,
  Coins,
} from "lucide-react";
import RichEditor from "./RichEditor";
import LetterDocumentView from "./LetterDocumentView";
import AttachmentUploader from "./AttachmentUploader";
import SearchableSelect from "./SearchableSelect";
import {
  getCurrentUser,
  getUsers,
  getBranches,
  compileTemplateContent,
  generateLetterNumber,
  saveLetter,
  formatRupiah,
  formatDateId,
  lockLetterNumberInHtml,
  syncPerihalInHtml,
  sanitizeLetterHeaderHtml,
  getGlobalDefaultViewers,
  calculateRequiredApprovalSteps,
} from "../services/storage";
import { notify } from "../utils/alert";
import { isDirekturUser } from "../utils";

// Menjamin strata persetujuan sesuai batasan nominal aturan perusahaan
export const ensureTiersForNominal = (steps, nominal, branch, users = []) => {
  if (!Array.isArray(steps) || steps.length === 0) {
    steps = [{ step: 1, approverRole: "Kepala Cabang", status: "pending" }];
  }
  if (!nominal || nominal <= 0) return steps;
  let result = [...steps];

  // 1. Cek apakah sudah ada step tingkat RSM / GM / Pembelian / Wadir (> 500rb s.d 5jt)
  const hasRsmOrGm = result.some((s) => {
    const role = (s.approverRole || s.title || "").toUpperCase();
    const max = Number(s.maxAmount);
    return (
      (max > 500000 && max <= 5000000) ||
      role.includes("RSM") ||
      role.includes("REGIONAL") ||
      role.includes("GENERAL MANAGER") ||
      role.includes("GM") ||
      role.includes("PEMBELIAN") ||
      role.includes("WAKIL DIREKTUR")
    );
  });

  // 2. Cek apakah sudah ada step tingkat Direksi / Direktur (> 5jt s.d Infinity)
  const hasDirektur = result.some((s) => {
    const role = (s.approverRole || s.title || "").toUpperCase();
    const max = Number(s.maxAmount);
    const isWadir = role.includes("WAKIL");
    return (
      max > 5000000 ||
      (!isWadir && s.maxAmount === null) ||
      (!isWadir && (role.includes("DIREKTUR") || role.includes("DIRECTOR")))
    );
  });

  // Jika nominal > 500.000 dan belum ada tier RSM/GM, otomatis tambahkan tier RSM/GM
  if (nominal > 500000 && !hasRsmOrGm) {
    const rsmUser =
      (branch?.rsmId ? users.find((u) => String(u.id) === String(branch.rsmId)) : null) ||
      users.find((u) => u.kodeJabatan === "J03" || (u.position || "").toUpperCase().includes("RSM")) ||
      users.find((u) => (u.position || "").toUpperCase().includes("GENERAL MANAGER") || (u.position || "").toUpperCase().includes("GM"));

    result.push({
      step: result.length + 1,
      approverRole: rsmUser?.position || "Regional Sales Manager (RSM)",
      title: rsmUser?.position || "Regional Sales Manager (RSM)",
      kodeJabatan: rsmUser?.kodeJabatan || "J03",
      specificUserId: rsmUser ? String(rsmUser.id) : null,
      specificUserName: rsmUser?.name || null,
      assignmentType: rsmUser ? "user" : "role",
      approverName: rsmUser?.name || null,
      maxAmount: 5000000,
      status: "pending",
      notes: "",
      date: null,
    });
  }

  // Jika nominal > 5.000.000 dan belum ada tier Direktur, otomatis tambahkan tier Direktur
  if (nominal > 5000000 && !hasDirektur) {
    const dirUser = users.find(isDirekturUser);
    result.push({
      step: result.length + 1,
      approverRole: dirUser?.position || "Direktur",
      title: dirUser?.position || "Direktur",
      kodeJabatan: dirUser?.kodeJabatan || "J01",
      specificUserId: dirUser ? String(dirUser.id) : null,
      specificUserName: dirUser?.name || null,
      assignmentType: dirUser ? "user" : "role",
      approverName: dirUser?.name || null,
      maxAmount: null,
      status: "pending",
      notes: "",
      date: null,
    });
  }

  return result.map((s, idx) => ({ ...s, step: idx + 1 }));
};

export default function LetterFormBuilder({
  template,
  initialLetter = null,
  onSaved,
  onCancel,
}) {
  const currentUser = getCurrentUser();
  const users = getUsers();
  const branches = getBranches();
  const currentBranch =
    branches.find(
      (b) => b.id === currentUser?.branchId || b.code === currentUser?.branchId,
    ) || {};
  const isPST =
    currentUser?.branchId === "PST" ||
    (currentUser?.branchName &&
      currentUser.branchName.toLowerCase().includes("pusat"));
  const isUserOM =
    /operation\s*manager|\bOM\b/i.test(currentUser?.position || "") ||
    currentUser?.kodeJabatan === "J08" ||
    /operation\s*manager|\bOM\b/i.test(currentUser?.roleLabel || "");
  const isUserSMM =
    /sales\s*marketing|\bSMM\b/i.test(currentUser?.position || "") ||
    currentUser?.kodeJabatan === "J07" ||
    /sales\s*marketing|\bSMM\b/i.test(currentUser?.roleLabel || "");
  const isMandiri =
    template?.id === "custom_blank" ||
    template?.code === "MANDIRI" ||
    template?.isManualNumber ||
    template?.isCustom;

  const [activeTab, setActiveTab] = useState(() =>
    initialLetter && !initialLetter.isDuplicate ? "preview" : "form",
  );
  const [showAttachmentManager, setShowAttachmentManager] = useState(false);
  const [showNominalMatrixModal, setShowNominalMatrixModal] = useState(false);
  const [fieldValues, setFieldValues] = useState(() => {
    const base = initialLetter?.fieldValues
      ? { ...initialLetter.fieldValues }
      : {};
    if (!isMandiri && template?.name) {
      if (!base.perihal && !base.f_perihal) {
        base.perihal = template.name.toUpperCase();
        base.f_perihal = template.name.toUpperCase();
      }
      if (!base.keperluan) {
        base.keperluan = template.name.toUpperCase();
      }
    }
    return base;
  });
  const [letterContent, setLetterContent] = useState(() => {
    if (initialLetter?.content) {
      if (
        isMandiri &&
        (initialLetter.content.includes("{{perihal}}") ||
          initialLetter.content.includes(
            "Sehubungan dengan kebutuhan operasional",
          ) ||
          initialLetter.content.includes("[Tulis uraian"))
      ) {
        return "<p><br></p>";
      }
      return sanitizeLetterHeaderHtml(initialLetter.content);
    }
    return isMandiri ? "<p><br></p>" : "";
  });
  const [letterNumber, setLetterNumber] = useState(() => {
    if (initialLetter?.letterNumber && !initialLetter.isDuplicate)
      return initialLetter.letterNumber;
    return generateLetterNumber(template, currentUser?.branchId) || "";
  });
  const [costItems, setCostItems] = useState(
    () =>
      initialLetter?.fieldValues?.rincian_biaya ||
      (template?.fields?.some((f) => f.type === "table_costs")
        ? [
            { item: "Uang Harian / Uang Makan", amount: 300000 },
            { item: "Transportasi PP", amount: 500000 },
          ]
        : []),
  );
  const [attachments, setAttachments] = useState(
    () =>
      initialLetter?.attachments ||
      initialLetter?.fieldValues?.attachments ||
      [],
  );

  // State Tata Letak & Ukuran Gambar Lampiran (Diatur di Tab Editor)
  const [imageLayout, setImageLayout] = useState(() => {
    return (
      initialLetter?.imageLayout ||
      initialLetter?.fieldValues?.imageLayout || {
        columns: 2,
        maxHeight: 280,
      }
    );
  });

  // State Goresan Paraf / Tanda Tangan Pemohon
  const [submitterSignature] = useState(
    () =>
      initialLetter?.submitterSignature ||
      initialLetter?.fieldValues?.submitterSignature ||
      null,
  );

  // State Layar Penuh (Word Fullscreen Mode)
  const [isWordFullscreen, setIsWordFullscreen] = useState(false);

  // State Panduan Matriks Batas Nominal Persetujuan (Wewenang)
  const [showLimitMatrix, setShowLimitMatrix] = useState(true);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && isWordFullscreen) {
        setIsWordFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isWordFullscreen]);

  // State kustomisasi Mengetahui (Fleksibel & opsional per surat)
  const [includeKnownBy, setIncludeKnownBy] = useState(() => {
    if (initialLetter?.includeKnownBy !== undefined)
      return Boolean(initialLetter.includeKnownBy);
    if (initialLetter?.fieldValues?.includeKnownBy !== undefined)
      return Boolean(initialLetter.fieldValues.includeKnownBy);
    // Aturan khusus: Jika OM mengajukan maka default aktif (harus ada yang mengetahui), jika SMM maka default non-aktif
    if (isUserOM) return true;
    if (isUserSMM) return false;
    return !isPST; // Default umum: Cabang aktif, Pusat (PST) non-aktif
  });

  // Sinkronkan otomatis default Mengetahui jika akun / peran aktif berganti saat membuat surat baru
  useEffect(() => {
    if (!initialLetter) {
      if (isUserOM) {
        setIncludeKnownBy(true);
      } else if (isUserSMM) {
        setIncludeKnownBy(false);
      }
    }
  }, [
    currentUser?.id,
    currentUser?.position,
    currentUser?.kodeJabatan,
    initialLetter,
    isUserOM,
    isUserSMM,
  ]);

  // Cari rekan manager di cabang yang sama dari database
  const defaultBranchManager = React.useMemo(() => {
    if (!currentUser || isPST) return null;
    const bId = currentUser.branchId;
    const cName = (currentUser.name || "").trim().toLowerCase();
    const branchUsers = users.filter((u) => {
      if (!u.name || u.name.trim().toLowerCase() === cName) return false;
      return u.branchId === bId;
    });

    const isUserOM =
      /operation\s*manager|\bOM\b/i.test(currentUser.position || "") ||
      currentUser.kodeJabatan === "J08";
    if (isUserOM) {
      // Jika pemohon OM, pihak mengetahui adalah SMM cabang tsb
      const smm = branchUsers.find(
        (u) =>
          u.kodeJabatan === "J07" ||
          /sales\s*marketing|\bSMM\b/i.test(u.position || ""),
      );
      if (smm) return smm;
    } else {
      // Jika pemohon SMM atau staff, pihak mengetahui adalah OM cabang tsb
      const om = branchUsers.find(
        (u) =>
          u.kodeJabatan === "J08" ||
          /operation\s*manager|\bOM\b/i.test(u.position || ""),
      );
      if (om) return om;
    }

    // Fallback: manager lain di cabang tersebut
    return (
      branchUsers.find(
        (u) =>
          (u.position || "").toLowerCase().includes("manager") ||
          ["J05", "J07", "J08"].includes(u.kodeJabatan),
      ) || null
    );
  }, [currentUser, users, isPST]);

  const [knownByName, setKnownByName] = useState(() => {
    if (initialLetter?.knownByName || initialLetter?.fieldValues?.knownByName) {
      return (
        initialLetter.knownByName || initialLetter.fieldValues?.knownByName
      );
    }
    return defaultBranchManager?.name || "";
  });

  const [knownByPosition, setKnownByPosition] = useState(() => {
    if (
      initialLetter?.knownByPosition ||
      initialLetter?.fieldValues?.knownByPosition
    ) {
      return (
        initialLetter.knownByPosition ||
        initialLetter.fieldValues?.knownByPosition
      );
    }
    return (
      defaultBranchManager?.position ||
      (isPST ? "Manajer Terkait" : "Manager Cabang")
    );
  });

  // Sinkronkan otomatis jika daftar user database baru saja termuat
  useEffect(() => {
    if (!initialLetter && defaultBranchManager && !knownByName) {
      setKnownByName(defaultBranchManager.name);
      setKnownByPosition(defaultBranchManager.position || "Manager Cabang");
    }
  }, [defaultBranchManager, initialLetter, knownByName]);

  // State Kustomisasi Jalur & Pejabat Persetujuan (Terutama Fleksibel untuk Pusat / User Tertentu)
  const [customApprovalSteps, setCustomApprovalSteps] = useState(() => {
    const raw =
      (Array.isArray(initialLetter?.allApprovalSteps) && initialLetter.allApprovalSteps.length > 0
        ? initialLetter.allApprovalSteps
        : null) ||
      (Array.isArray(initialLetter?.fieldValues?.allApprovalSteps) && initialLetter.fieldValues.allApprovalSteps.length > 0
        ? initialLetter.fieldValues.allApprovalSteps
        : null) ||
      (Array.isArray(initialLetter?.approvalHistory) && initialLetter.approvalHistory.length > 0
        ? initialLetter.approvalHistory
        : null) ||
      (Array.isArray(template?.approvalSteps) && template.approvalSteps.length > 0
        ? template.approvalSteps
        : [{ step: 1, approverRole: "Kepala Cabang" }]);

    const mapped = raw.map((s, idx) => {
      const isRsmStep =
        s.kodeJabatan === "J03" ||
        (s.approverRole &&
          (s.approverRole.toLowerCase().includes("rsm") ||
            s.approverRole.toLowerCase().includes("regional sales manager")));

      // Jika step adalah RSM dan cabang punya mapping RSM, otomatis pasangkan RSM cabang tsb
      const assignedUserId =
        s.specificUserId ||
        (isRsmStep && currentBranch?.rsmId ? currentBranch.rsmId : null);
      const assignedUserName =
        s.specificUserName ||
        (isRsmStep && currentBranch?.rsmName ? currentBranch.rsmName : null);
      const approverName =
        s.approverName ||
        (isRsmStep && currentBranch?.rsmName ? currentBranch.rsmName : null);

      return {
        step: idx + 1,
        approverRole: s.approverRole || s.title || `Persetujuan Tahap ${idx + 1}`,
        title: s.title || s.approverRole || `Persetujuan Tahap ${idx + 1}`,
        kodeJabatan: s.kodeJabatan || null,
        specificUserId: assignedUserId ? String(assignedUserId) : null,
        specificUserName: assignedUserName,
        assignmentType: s.assignmentType || (assignedUserId ? "user" : "role"),
        approverName: approverName,
        maxAmount: s.maxAmount !== undefined ? s.maxAmount : null,
        status: s.status || "pending",
        notes: s.notes || "",
        date: s.date || null,
      };
    });

    const initNominal = Number(
      initialLetter?.nominal ||
      initialLetter?.fieldValues?.nominal_pengajuan ||
      initialLetter?.fieldValues?.nominal ||
      0
    );
    return ensureTiersForNominal(mapped, initNominal, currentBranch, users);
  });

  // State Input Form Nominal Pengajuan (Menentukan limit persetujuan secara otomatis)
  const [nominalInputValue, setNominalInputValue] = useState(() => {
    if (initialLetter?.nominal)
      return Number(initialLetter.nominal).toLocaleString("id-ID");
    if (initialLetter?.fieldValues?.nominal_pengajuan)
      return Number(initialLetter.fieldValues.nominal_pengajuan).toLocaleString(
        "id-ID",
      );
    if (initialLetter?.fieldValues?.total_biaya)
      return Number(initialLetter.fieldValues.total_biaya).toLocaleString(
        "id-ID",
      );
    return "";
  });

  // Opsi Limit Nominal Persetujuan (bisa diaktifkan/dinonaktifkan per ajuan baik ada template maupun surat mandiri)
  const [useNominalLimit, setUseNominalLimit] = useState(() => {
    if (initialLetter?.hasNominalLimit !== undefined) {
      return Boolean(initialLetter.hasNominalLimit);
    }
    if (initialLetter?.fieldValues?.hasNominalLimit !== undefined) {
      return Boolean(initialLetter.fieldValues.hasNominalLimit);
    }
    return Boolean(template?.hasNominalLimit);
  });

  // State Siapa Saja yang Boleh Melihat Surat (Tembusan / Allowed Viewers)
  const [allowedViewers, setAllowedViewers] = useState(() => {
    if (
      initialLetter?.allowedViewers &&
      Array.isArray(initialLetter.allowedViewers)
    ) {
      return initialLetter.allowedViewers;
    }
    // Gabungkan default global (untuk SEMUA surat) + default khusus template (jika ada)
    const globals = getGlobalDefaultViewers() || [];
    const tplDefaults = template?.defaultViewers || [];
    const combined = [...globals];
    tplDefaults.forEach((tv) => {
      const tvId = String(tv.userId || tv.id || tv);
      if (!combined.some((g) => String(g.userId || g.id || g) === tvId)) {
        combined.push(tv);
      }
    });
    return combined;
  });

  // Set ID user yang masuk auto-checklist (global default atau template default)
  const autoCheckedUserIds = React.useMemo(() => {
    const globals = getGlobalDefaultViewers() || [];
    const tplDefaults = template?.defaultViewers || [];
    const ids = new Set();
    globals.forEach((g) => ids.add(String(g.userId || g.id || g)));
    tplDefaults.forEach((t) => ids.add(String(t.userId || t.id || t)));
    return ids;
  }, [template]);
  const [showViewerModal, setShowViewerModal] = useState(false);
  const [viewerSearchQuery, setViewerSearchQuery] = useState("");
  const [viewerBranchFilter, setViewerBranchFilter] = useState("ALL");

  const templateId = template?.id;
  const initialLetterId = initialLetter?.id;
  const currentUserId = currentUser?.id;

  useEffect(() => {
    if (initialLetter) {
      setFieldValues(initialLetter.fieldValues || {});
      setAttachments(
        initialLetter.attachments ||
          initialLetter.fieldValues?.attachments ||
          [],
      );
      if (initialLetter.includeKnownBy !== undefined) {
        setIncludeKnownBy(Boolean(initialLetter.includeKnownBy));
      } else if (initialLetter.fieldValues?.includeKnownBy !== undefined) {
        setIncludeKnownBy(Boolean(initialLetter.fieldValues.includeKnownBy));
      }
      if (initialLetter.knownByName || initialLetter.fieldValues?.knownByName) {
        setKnownByName(
          initialLetter.knownByName || initialLetter.fieldValues?.knownByName,
        );
      }
      if (
        initialLetter.knownByPosition ||
        initialLetter.fieldValues?.knownByPosition
      ) {
        setKnownByPosition(
          initialLetter.knownByPosition ||
            initialLetter.fieldValues?.knownByPosition,
        );
      }

      let num = initialLetter.letterNumber || "";
      if (!num) {
        num = generateLetterNumber(template, currentUser?.branchId);
      } else if (!isMandiri) {
        // Jika draft lama menyimpan nomor surat panjang / rusak, reset ke pola baku baru
        if (
          num.includes("TGR/SP/VII") ||
          (typeof num === "string" && num.split("/").length > 5)
        ) {
          num = generateLetterNumber(template, currentUser?.branchId);
        }
      }
      let content = initialLetter.content || "";
      if (isMandiri) {
        content = content.replace(
          /<p[^>]*style="[^"]*text-align:\s*right[^"]*"[^>]*>[\s\S]*?<\/p>\s*(?=<table)/i,
          "",
        );
      }
      setLetterNumber(num);
      setLetterContent(lockLetterNumberInHtml(content, num));
      if (initialLetter.fieldValues?.rincian_biaya) {
        setCostItems(initialLetter.fieldValues.rincian_biaya);
      }
      if (initialLetter.nominal) {
        setNominalInputValue(
          Number(initialLetter.nominal).toLocaleString("id-ID"),
        );
      } else if (initialLetter.fieldValues?.nominal_pengajuan) {
        setNominalInputValue(
          Number(initialLetter.fieldValues.nominal_pengajuan).toLocaleString(
            "id-ID",
          ),
        );
      } else if (initialLetter.fieldValues?.nominal) {
        setNominalInputValue(
          Number(initialLetter.fieldValues.nominal).toLocaleString("id-ID"),
        );
      }
      if (initialLetter.imageLayout || initialLetter.fieldValues?.imageLayout) {
        setImageLayout(
          initialLetter.imageLayout || initialLetter.fieldValues?.imageLayout,
        );
      }
      if (
        initialLetter.allowedViewers ||
        initialLetter.fieldValues?.allowedViewers
      ) {
        setAllowedViewers(
          initialLetter.allowedViewers ||
            initialLetter.fieldValues?.allowedViewers ||
            [],
        );
      }

      // Sinkronkan jalur persetujuan dari initialLetter / duplikasi
      const rawSteps =
        (Array.isArray(initialLetter.allApprovalSteps) && initialLetter.allApprovalSteps.length > 0
          ? initialLetter.allApprovalSteps
          : null) ||
        (Array.isArray(initialLetter.fieldValues?.allApprovalSteps) && initialLetter.fieldValues.allApprovalSteps.length > 0
          ? initialLetter.fieldValues.allApprovalSteps
          : null) ||
        (Array.isArray(initialLetter.approvalHistory) && initialLetter.approvalHistory.length > 0
          ? initialLetter.approvalHistory
          : null);
      if (rawSteps) {
        const mapped = rawSteps.map((s, idx) => ({
          step: idx + 1,
          approverRole: s.approverRole || s.title || `Persetujuan Tahap ${idx + 1}`,
          title: s.title || s.approverRole || `Persetujuan Tahap ${idx + 1}`,
          kodeJabatan: s.kodeJabatan || null,
          specificUserId: s.specificUserId ? String(s.specificUserId) : null,
          specificUserName: s.specificUserName || s.approverName || null,
          assignmentType: s.assignmentType || (s.specificUserId ? "user" : "role"),
          approverName: s.approverName || s.specificUserName || null,
          maxAmount: s.maxAmount !== undefined ? s.maxAmount : null,
          status: s.status || "pending",
          notes: s.notes || "",
          date: s.date || null,
        }));
        const nom = Number(
          initialLetter.nominal ||
          initialLetter.fieldValues?.nominal_pengajuan ||
          initialLetter.fieldValues?.nominal ||
          0
        );
        setCustomApprovalSteps(ensureTiersForNominal(mapped, nom, currentBranch, users));
      }

      setActiveTab("preview");
    } else {
      // Prefill defaults based on logged-in user
      const defaults = {
        nama_pemohon: currentUser?.name || "",
        jabatan: currentUser?.position || "",
        nama_cabang: currentUser?.branchName || "",
        ...(!isMandiri && template?.name
          ? {
              perihal: template.name.toUpperCase(),
              f_perihal: template.name.toUpperCase(),
              keperluan: template.name.toUpperCase(),
            }
          : {}),
      };
      setFieldValues(defaults);
      const autoNum = generateLetterNumber(template, currentUser?.branchId);
      setLetterNumber(autoNum);
    }
  }, [templateId, initialLetterId, currentUserId, initialLetter?.isDuplicate, initialLetter?.duplicatedFromNumber]);

  const handleFieldChange = (name, value) => {
    const isPerihal =
      name === "perihal" ||
      name === "f_perihal" ||
      name?.toLowerCase().includes("perihal") ||
      name?.toLowerCase().includes("judul");
    const formattedValue =
      isPerihal && typeof value === "string" ? value.toUpperCase() : value;

    setFieldValues((prev) => ({ ...prev, [name]: formattedValue }));
    if ((name === "perihal" || name === "f_perihal") && letterContent) {
      setLetterContent((prev) =>
        prev ? syncPerihalInHtml(prev, formattedValue) : "",
      );
    }
  };

  // Cost items handlers for PERDIN
  const addCostRow = () => {
    setCostItems([...costItems, { item: "", amount: 0 }]);
  };

  const updateCostRow = (index, field, value) => {
    const updated = [...costItems];
    updated[index][field] = field === "amount" ? Number(value) || 0 : value;
    setCostItems(updated);
  };

  const removeCostRow = (index) => {
    setCostItems(costItems.filter((_, i) => i !== index));
  };

  const totalCost = costItems.reduce(
    (acc, curr) => acc + (Number(curr.amount) || 0),
    0,
  );

  // Sync otomatis saat tabel rincian biaya berubah
  useEffect(() => {
    if (totalCost > 0) {
      setNominalInputValue(Number(totalCost).toLocaleString("id-ID"));
    }
  }, [totalCost]);

  // Hitung nominal aktual untuk evaluasi limit wewenang persetujuan
  const currentNominal = React.useMemo(() => {
    // 1. Prioritas utama: input manual nominal pengajuan pada header form
    if (nominalInputValue) {
      const clean = parseInt(
        String(nominalInputValue).replace(/[^0-9]/g, ""),
        10,
      );
      if (!isNaN(clean) && clean > 0) return clean;
    }
    if (fieldValues.nominal_pengajuan) {
      const clean =
        typeof fieldValues.nominal_pengajuan === "number"
          ? fieldValues.nominal_pengajuan
          : parseInt(
              String(fieldValues.nominal_pengajuan).replace(/[^0-9]/g, ""),
              10,
            );
      if (!isNaN(clean) && clean > 0) return clean;
    }

    // 2. Prioritas kedua: total rincian biaya (jika ada tabel biaya terisi)
    if (totalCost > 0) return totalCost;

    // 3. Prioritas ketiga: kolom form dinamis sesuai setting template
    if (
      template?.nominalField &&
      template.nominalField !== "total_biaya" &&
      template.nominalField !== "auto" &&
      template.nominalField !== "nominal_pengajuan"
    ) {
      const val = fieldValues[template.nominalField];
      if (typeof val === "number") return val;
      if (typeof val === "string") {
        const clean = parseInt(String(val).replace(/[^0-9]/g, ""), 10);
        return clean || 0;
      }
      return 0;
    }

    const manual = fieldValues.nominal;
    if (manual) {
      const clean = parseInt(String(manual).replace(/[^0-9]/g, ""), 10);
      return clean || 0;
    }
    return 0;
  }, [nominalInputValue, fieldValues, totalCost, template]);

  // Evaluasi jalur persetujuan yang aktif berdasarkan batas nominal
  const activeApprovalSteps = React.useMemo(() => {
    // Jika nominal kosong atau 0, semua pejabat bertahap normal
    if (!currentNominal || currentNominal <= 0) {
      return customApprovalSteps;
    }
    // Jika surat sudah diajukan/berjalan (bukan draft baru / bukan duplikasi), jangan potong riwayat persetujuannya
    if (
      initialLetter &&
      initialLetter.status !== "draft" &&
      !initialLetter.isDuplicate &&
      Array.isArray(initialLetter.approvalHistory) &&
      initialLetter.approvalHistory.length > 0
    ) {
      return customApprovalSteps;
    }

    let targetIdx = -1;
    for (let i = 0; i < customApprovalSteps.length; i++) {
      const step = customApprovalSteps[i];
      let stepMax = Number(step.maxAmount);

      // Default batas maksimal cerdas jika belum diatur di template
      if (!stepMax || isNaN(stepMax) || stepMax <= 0) {
        const role = (step.approverRole || step.title || "").toUpperCase();
        if (
          role.includes("GENERAL MANAGER") ||
          role.includes("GM") ||
          role.includes("WAKIL DIREKTUR") ||
          role.includes("RSM") ||
          role.includes("REGIONAL")
        ) {
          stepMax = 5000000;
        } else if (role.includes("DIREKTUR") || role.includes("DIRECTOR")) {
          stepMax = Infinity;
        } else if (
          role.includes("MANAGER") ||
          role.includes("MANAJER") ||
          role.includes("HEAD") ||
          role.includes("SMM") ||
          role.includes("OM") ||
          role.includes("KACAB") ||
          role.includes("KEPALA CABANG")
        ) {
          stepMax = 500000;
        } else {
          stepMax = 300000;
        }
      }

      if (stepMax && stepMax > 0 && currentNominal <= stepMax) {
        targetIdx = i;
        break;
      }
    }

    if (targetIdx === -1) {
      targetIdx = customApprovalSteps.length - 1;
    }

    return customApprovalSteps.slice(0, targetIdx + 1).map((s, idx) => ({
      ...s,
      step: idx + 1,
    }));
  }, [customApprovalSteps, currentNominal, initialLetter]);

  // Sinkronkan tier otomatis jika nominal bertambah melampaui batas kewenangan
  useEffect(() => {
    if (currentNominal > 500000) {
      setCustomApprovalSteps((prev) => {
        const adjusted = ensureTiersForNominal(
          prev,
          currentNominal,
          currentBranch,
          users,
        );
        if (adjusted.length !== prev.length) {
          return adjusted;
        }
        return prev;
      });
    }
  }, [currentNominal, currentBranch, users]);

  const decodeHtmlEntities = (str) => {
    if (!str) return "";
    return str
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ");
  };

  // Ambil teks Perihal aktual dari isi surat (agar header judul, preview, dan database selalu sama)
  const extractPerihal = (content) => {
    if (!content) return "";
    const match =
      content.match(
        /Perihal\s*<\/strong>\s*<\/td>\s*<td[^>]*>\s*:\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i,
      ) ||
      content.match(
        /Perihal\s*<\/td>\s*<td[^>]*>\s*:\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i,
      ) ||
      content.match(/Perihal\s*:\s*([^<\n\r]+)/i);
    if (match && match[1]) {
      const clean = match[1].replace(/<[^>]*>/g, "").trim();
      if (clean && !clean.includes("{{") && clean !== "-")
        return decodeHtmlEntities(clean);
    }
    return "";
  };

  const perihalFromFields =
    fieldValues["perihal"] ||
    fieldValues["f_perihal"] ||
    (!isMandiri && template?.name ? template.name : "");
  const rawTitle = decodeHtmlEntities(
    (perihalFromFields && perihalFromFields.trim()) ||
      extractPerihal(letterContent) ||
      initialLetter?.title?.replace(/\s*-\s*[^-]+$/, "").trim() ||
      template.name,
  );
  const effectiveTitle = rawTitle ? rawTitle.trim().toUpperCase() : "";

  // Template HTML Resmi Otomatis untuk Surat Custom / Mandiri
  const buildMandiriHeaderHtml = (targetNum, targetPerihal) => {
    const numDisplay = targetNum || letterNumber || "[NOMOR SURAT]";
    const perihalDisplay = (
      targetPerihal ||
      fieldValues.perihal ||
      fieldValues.f_perihal ||
      effectiveTitle ||
      "Permohonan"
    )
      .trim()
      .toUpperCase();
    const submitterName = currentUser?.name || "Pemohon";
    const dariDisplay = submitterName;
    const lockedBadge = `<span class="locked-letter-number" contenteditable="false" style="user-select: none; font-weight: bold; color: #000000; background-color: #f8fafc; padding: 1px 5px; border-radius: 3px; border: 1px solid #cbd5e1; cursor: not-allowed; display: inline-block;" title="Nomor surat resmi otomatis dari sistem, tidak dapat diedit">${numDisplay}</span>`;

    return `<table style="width: 100%; border: none; border-collapse: collapse; margin-bottom: 14px; font-family: inherit; font-size: 11pt; table-layout: fixed;">
  <tbody>
    <tr>
      <td style="width: 15%; vertical-align: top; padding: 2px 0;"><strong>Nomor</strong></td>
      <td style="width: 3%; vertical-align: top; padding: 2px 0;">:</td>
      <td style="vertical-align: top; padding: 2px 0;">${lockedBadge}</td>
    </tr>
    <tr>
      <td style="vertical-align: top; padding: 2px 0;"><strong>Lampiran</strong></td>
      <td style="vertical-align: top; padding: 2px 0;">:</td>
      <td style="vertical-align: top; padding: 2px 0;">-</td>
    </tr>
    <tr>
      <td style="vertical-align: top; padding: 2px 0;"><strong>Perihal</strong></td>
      <td style="vertical-align: top; padding: 2px 0;">:</td>
      <td style="vertical-align: top; padding: 2px 0;"><strong>${perihalDisplay}</strong></td>
    </tr>
    <tr>
      <td style="vertical-align: top; padding: 2px 0;"><strong>Dari</strong></td>
      <td style="vertical-align: top; padding: 2px 0;">:</td>
      <td style="vertical-align: top; padding: 2px 0;">${dariDisplay}</td>
    </tr>
    <tr>
      <td style="vertical-align: top; padding: 2px 0;"><strong>Kepada</strong></td>
      <td style="vertical-align: top; padding: 2px 0;">:</td>
      <td style="vertical-align: top; padding: 2px 0;">Yth. [Pimpinan / Manajer Terkait]</td>
    </tr>
  </tbody>
</table>
<p><br></p>
<p>Dengan hormat,</p>
<p>Bersama surat ini, kami bermaksud mengajukan permohonan dengan rincian sebagai berikut:</p>
<p><br></p>`;
  };

  // Validasi kolom wajib (termasuk Perihal Surat tidak boleh lanjut jika kosong)
  const validateRequiredFields = () => {
    const perihalVal = (
      fieldValues["perihal"] ||
      fieldValues["f_perihal"] ||
      (!isMandiri && template?.name ? template.name : "") ||
      extractPerihal(letterContent) ||
      ""
    ).trim();

    if (!perihalVal) {
      notify.warning(
        "Perihal Surat Wajib Diisi",
        "Silakan isi Keperluan / Perihal Surat terlebih dahulu sebelum melanjutkan ke pratinjau atau mengirim surat.",
      );
      const el =
        document.querySelector('input[name="perihal"]') ||
        document.querySelector('input[placeholder*="Permohonan"]');
      if (el) {
        el.focus();
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return false;
    }

    const missing = (template.fields || []).filter((f) => {
      const n = (f.name || "").toLowerCase();
      const l = (f.label || "").toLowerCase();
      if (
        isMandiri &&
        (n === "tujuan" ||
          l.includes("tujuan") ||
          n === "ringkasan" ||
          l.includes("pokok isi"))
      ) {
        return false;
      }

      // Hilangkan dan abaikan validasi untuk Uraian Pengajuan / Ringkasan
      if (
        n === "ringkasan" ||
        l.includes("ringkasan") ||
        n === "uraian_pengajuan" ||
        l.includes("uraian pengajuan") ||
        (n === "uraian" && f.type !== "table_costs") ||
        (l === "uraian" && f.type !== "table_costs")
      ) {
        return false;
      }

      // Abaikan nama pemohon dan keperluan
      if (
        n === "keperluan" ||
        l === "keperluan" ||
        l.includes("keperluan") ||
        n === "nama_pemohon" ||
        l.includes("nama pemohon")
      )
        return false;

      // Jika bukan mandiri, perihal otomatis terisi dari judul template
      if (
        !isMandiri &&
        (n === "perihal" || n === "f_perihal" || l.includes("perihal"))
      )
        return false;

      return f.required && !String(fieldValues[f.name] || "").trim();
    });

    if (missing.length > 0) {
      const cleanName = missing[0].label.replace(/\*+$/, "").trim();
      notify.warning(
        "Lengkapi Isian Wajib",
        `Kolom "${cleanName}" wajib diisi sebelum melanjutkan.`,
      );
      const el = document.querySelector(`[name="${missing[0].name}"]`);
      if (el) {
        el.focus();
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return false;
    }

    // Validasi Jalur Persetujuan Pejabat: Setiap tingkat aktif WAJIB memilih Pejabat Penyetuju
    const stepsToValidate =
      currentNominal > 0 ? activeApprovalSteps : customApprovalSteps;
    if (!stepsToValidate || stepsToValidate.length === 0) {
      notify.warning(
        "Pejabat Penyetuju Wajib Diisi",
        "Surat harus memiliki minimal 1 pejabat penyetuju pada Jalur Persetujuan Pejabat.",
      );
      return false;
    }

    const unassignedIndex = stepsToValidate.findIndex(
      (s) => !s.specificUserId && !s.approverName,
    );
    if (unassignedIndex >= 0) {
      notify.warning(
        "Pejabat Penyetuju Wajib Dipilih",
        `Silakan pilih Pejabat Penyetuju untuk Tingkat #${unassignedIndex + 1} (${stepsToValidate[unassignedIndex].title || stepsToValidate[unassignedIndex].approverRole || "Pejabat"}) pada Jalur Persetujuan Pejabat terlebih dahulu.`,
      );
      const approvalSection = document.getElementById("approval-steps-section");
      if (approvalSection) {
        approvalSection.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return false;
    }

    // Validasi Pihak Mengetahui: OM wajib menyertakan pihak mengetahui
    if (isUserOM && !includeKnownBy) {
      notify.warning(
        "Pihak Mengetahui Wajib Ada",
        "Pengajuan dari Operation Manager (OM) wajib menyertakan tanda tangan pihak Mengetahui (SMM Cabang).",
      );
      return false;
    }

    if (includeKnownBy && !knownByName?.trim()) {
      notify.warning(
        "Pejabat Mengetahui Wajib Dipilih",
        "Tanda tangan Mengetahui diaktifkan. Silakan pilih Pejabat Mengetahui terlebih dahulu.",
      );
      return false;
    }

    return true;
  };

  // Step transition: compile template into preview/editor content only if content is empty
  const handleProceedToPreview = () => {
    if (!validateRequiredFields()) return;

    const currentNumber = isMandiri
      ? letterNumber || generateLetterNumber(template, currentUser.branchId)
      : initialLetter?.letterNumber ||
        letterNumber ||
        generateLetterNumber(template, currentUser.branchId);
    if (!letterNumber) setLetterNumber(currentNumber);

    if (isMandiri) {
      const perihal = (
        fieldValues.perihal ||
        fieldValues.f_perihal ||
        effectiveTitle ||
        ""
      )
        .trim()
        .toUpperCase();
      const isBoilerplate =
        !letterContent ||
        letterContent.trim() === "<p><br></p>" ||
        letterContent.trim() === "<p></p>" ||
        letterContent.includes("{{perihal}}") ||
        letterContent.includes("Di Tempat") ||
        letterContent.includes("Sehubungan dengan kebutuhan operasional") ||
        letterContent.includes("[Tulis uraian");

      if (
        isBoilerplate ||
        !letterContent ||
        !letterContent.includes("<table")
      ) {
        setLetterContent(buildMandiriHeaderHtml(currentNumber, perihal));
      } else {
        setLetterContent((prev) => {
          let finalHtml = sanitizeLetterHeaderHtml(prev);
          finalHtml = lockLetterNumberInHtml(finalHtml, currentNumber);
          if (perihal) {
            finalHtml = syncPerihalInHtml(finalHtml, perihal);
          }
          return finalHtml;
        });
      }
      setActiveTab("preview");
      return;
    }

    const perihal = (fieldValues.perihal || fieldValues.f_perihal || "").trim();

    if (!letterContent) {
      const valuesWithCosts = {
        ...fieldValues,
        rincian_biaya: costItems,
        total_biaya: totalCost,
      };

      const compiled = compileTemplateContent(template, valuesWithCosts, {
        nomor_surat: currentNumber || "",
        nama_cabang: currentUser.branchName,
        tanggal_surat: formatDateId(new Date()),
      });

      let finalHtml = sanitizeLetterHeaderHtml(compiled);
      finalHtml = lockLetterNumberInHtml(finalHtml, currentNumber);
      if (perihal) {
        finalHtml = syncPerihalInHtml(finalHtml, perihal);
      }
      setLetterContent(finalHtml);
    } else {
      setLetterContent((prev) => {
        let finalHtml = sanitizeLetterHeaderHtml(prev);
        finalHtml = lockLetterNumberInHtml(finalHtml, currentNumber);
        if (perihal) {
          finalHtml = syncPerihalInHtml(finalHtml, perihal);
        }
        return finalHtml;
      });
    }
    setActiveTab("preview");
  };

  const handleOpenWordEditor = () => {
    if (activeTab === "form" && !validateRequiredFields()) return;

    const currentNumber = isMandiri
      ? letterNumber || generateLetterNumber(template, currentUser.branchId)
      : initialLetter?.letterNumber ||
        letterNumber ||
        generateLetterNumber(template, currentUser.branchId);
    if (!letterNumber) setLetterNumber(currentNumber);

    if (isMandiri) {
      const perihal = (
        fieldValues.perihal ||
        fieldValues.f_perihal ||
        effectiveTitle ||
        ""
      )
        .trim()
        .toUpperCase();
      const isBoilerplate =
        !letterContent ||
        letterContent.trim() === "<p><br></p>" ||
        letterContent.trim() === "<p></p>" ||
        letterContent.includes("{{perihal}}") ||
        letterContent.includes("Di Tempat") ||
        letterContent.includes("Sehubungan dengan kebutuhan operasional") ||
        letterContent.includes("[Tulis uraian");

      if (
        isBoilerplate ||
        !letterContent ||
        !letterContent.includes("<table")
      ) {
        setLetterContent(buildMandiriHeaderHtml(currentNumber, perihal));
      } else {
        setLetterContent((prev) => {
          let finalHtml = sanitizeLetterHeaderHtml(prev);
          finalHtml = lockLetterNumberInHtml(finalHtml, currentNumber);
          if (perihal) {
            finalHtml = syncPerihalInHtml(finalHtml, perihal);
          }
          return finalHtml;
        });
      }
      setIsWordFullscreen(true);
      return;
    }

    const perihal = (fieldValues.perihal || fieldValues.f_perihal || "").trim();

    if (!letterContent) {
      const valuesWithCosts = {
        ...fieldValues,
        rincian_biaya: costItems,
        total_biaya: totalCost,
      };

      const compiled = compileTemplateContent(template, valuesWithCosts, {
        nomor_surat: currentNumber || "",
        nama_cabang: currentUser.branchName,
        tanggal_surat: formatDateId(new Date()),
      });

      let finalHtml = sanitizeLetterHeaderHtml(compiled);
      finalHtml = lockLetterNumberInHtml(finalHtml, currentNumber);
      if (perihal) {
        finalHtml = syncPerihalInHtml(finalHtml, perihal);
      }
      setLetterContent(finalHtml);
    } else {
      setLetterContent((prev) => {
        let finalHtml = sanitizeLetterHeaderHtml(prev);
        finalHtml = lockLetterNumberInHtml(finalHtml, currentNumber);
        if (perihal) {
          finalHtml = syncPerihalInHtml(finalHtml, perihal);
        }
        return finalHtml;
      });
    }
    setIsWordFullscreen(true);
  };

  const handleSaveDraft = () => {
    const persistentAttachments = attachments.map((a) => {
      const url =
        a.url ||
        (typeof a.dataUrl === "string" &&
        (a.dataUrl.startsWith("/lampiran") || a.dataUrl.startsWith("http"))
          ? a.dataUrl
          : "");
      return {
        id: a.id,
        name: a.name,
        size: a.size,
        extension: a.extension,
        category: a.category,
        url,
        dataUrl: a.dataUrl || url || "",
        uploadedAt: a.uploadedAt,
      };
    });

    const payload = {
      id: initialLetter?.isDuplicate ? null : initialLetter?.id,
      templateId: template.id,
      letterNumber: letterNumber || "",
      title: effectiveTitle,
      includeKnownBy,
      knownByName: includeKnownBy ? knownByName : "",
      knownByPosition: includeKnownBy ? knownByPosition : "",
      allowedViewers,
      imageLayout,
      submitterSignature: submitterSignature || null,
      nominal: currentNominal,
      hasNominalLimit: currentNominal > 0,
      allApprovalSteps: customApprovalSteps,
      approvalHistory:
        currentNominal > 0 ? activeApprovalSteps : customApprovalSteps,
      fieldValues: {
        ...fieldValues,
        allApprovalSteps: customApprovalSteps,
        nominal: currentNominal,
        nominal_pengajuan: currentNominal,
        hasNominalLimit: currentNominal > 0,
        submitterSignature: submitterSignature || null,
        rincian_biaya: costItems,
        total_biaya: totalCost,
        attachments: persistentAttachments,
        includeKnownBy,
        knownByName: includeKnownBy ? knownByName : "",
        knownByPosition: includeKnownBy ? knownByPosition : "",
        allowedViewers,
        imageLayout,
      },
      attachments: persistentAttachments,
      content: isMandiri
        ? letterContent &&
          !letterContent.includes("Sehubungan dengan kebutuhan operasional") &&
          letterContent.trim() !== "<p><br></p>" &&
          letterContent.trim() !== "<p></p>"
          ? lockLetterNumberInHtml(
              syncPerihalInHtml(letterContent, effectiveTitle),
              letterNumber,
            )
          : buildMandiriHeaderHtml(letterNumber, effectiveTitle)
        : lockLetterNumberInHtml(
            syncPerihalInHtml(
              letterContent ||
                compileTemplateContent(template, {
                  ...fieldValues,
                  rincian_biaya: costItems,
                }),
              fieldValues.perihal || fieldValues.f_perihal,
            ),
            letterNumber,
          ),
    };
    const saved = saveLetter(payload, false);
    const isEditMode = !!initialLetter;
    notify.success(
      isEditMode ? "Perubahan Disimpan" : "Draft Disimpan",
      isEditMode
        ? "Perubahan isi surat berhasil disimpan."
        : "Draft surat berhasil disimpan dan dapat dilanjutkan sewaktu-waktu.",
    );
    if (onSaved) onSaved(saved);
  };

  // Shortcut Keyboard Global: Ctrl+S untuk simpan draft otomatis
  useEffect(() => {
    const handleGlobalShortcuts = (e) => {
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;
      if (isCtrlOrCmd && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveDraft();
      }
    };
    window.addEventListener("keydown", handleGlobalShortcuts);
    return () => window.removeEventListener("keydown", handleGlobalShortcuts);
  }, [handleSaveDraft]);

  const handleSubmit = async () => {
    if (!validateRequiredFields()) return;

    const isPending = initialLetter?.status === "pending";
    const confirmed = await notify.confirm({
      title: isPending ? "Perbarui Surat Ajuan?" : "Kirim Surat Ajuan?",
      text: isPending
        ? "Perubahan surat akan disimpan dan tetap melanjutkan alur persetujuan."
        : "Surat akan dikirimkan ke alur persetujuan pejabat dan tidak dapat diedit setelah disetujui penuh.",
      confirmText: isPending ? "Ya, Perbarui Surat" : "Ya, Ajukan Surat",
      icon: "question",
      confirmColor: "#4f46e5",
    });

    if (!confirmed) return;

    const persistentAttachments = attachments.map((a) => {
      const url =
        a.url ||
        (typeof a.dataUrl === "string" &&
        (a.dataUrl.startsWith("/lampiran") || a.dataUrl.startsWith("http"))
          ? a.dataUrl
          : "");
      return {
        id: a.id,
        name: a.name,
        size: a.size,
        extension: a.extension,
        category: a.category,
        url,
        dataUrl: a.dataUrl || url || "",
        uploadedAt: a.uploadedAt,
      };
    });

    const payload = {
      id: initialLetter?.isDuplicate ? null : initialLetter?.id,
      templateId: template.id,
      letterNumber: letterNumber || "",
      title: effectiveTitle,
      includeKnownBy,
      knownByName: includeKnownBy ? knownByName : "",
      knownByPosition: includeKnownBy ? knownByPosition : "",
      allowedViewers,
      imageLayout,
      submitterSignature: submitterSignature || null,
      nominal: currentNominal,
      hasNominalLimit: currentNominal > 0,
      allApprovalSteps: customApprovalSteps,
      approvalHistory:
        currentNominal > 0 ? activeApprovalSteps : customApprovalSteps,
      fieldValues: {
        ...fieldValues,
        allApprovalSteps: customApprovalSteps,
        nominal: currentNominal,
        nominal_pengajuan: currentNominal,
        hasNominalLimit: currentNominal > 0,
        submitterSignature: submitterSignature || null,
        rincian_biaya: costItems,
        total_biaya: totalCost,
        attachments: persistentAttachments,
        includeKnownBy,
        knownByName: includeKnownBy ? knownByName : "",
        knownByPosition: includeKnownBy ? knownByPosition : "",
        allowedViewers,
        imageLayout,
      },
      attachments: persistentAttachments,
      content: isMandiri
        ? letterContent &&
          !letterContent.includes("Sehubungan dengan kebutuhan operasional") &&
          letterContent.trim() !== "<p><br></p>" &&
          letterContent.trim() !== "<p></p>"
          ? lockLetterNumberInHtml(
              syncPerihalInHtml(letterContent, effectiveTitle),
              letterNumber,
            )
          : buildMandiriHeaderHtml(letterNumber, effectiveTitle)
        : lockLetterNumberInHtml(
            syncPerihalInHtml(
              letterContent ||
                compileTemplateContent(template, {
                  ...fieldValues,
                  rincian_biaya: costItems,
                }),
              fieldValues.perihal || fieldValues.f_perihal,
            ),
            letterNumber,
          ),
    };
    const saved = saveLetter(payload, true);
    notify.success(
      isPending ? "Surat Diperbarui!" : "Surat Diajukan!",
      `Surat berhasil disimpan dengan nomor: ${saved.letterNumber || "(Tanpa Nomor)"}`,
    );
    if (onSaved) onSaved(saved);
  };

  // Generate available variables for editor insertion
  const availableVariables = [
    { key: "nomor_surat", label: "Nomor Surat" },
    { key: "nama_cabang", label: "Nama Cabang" },
    { key: "tanggal_surat", label: "Tanggal Surat" },
    ...(template.fields || []).map((f) => ({ key: f.name, label: f.label })),
  ];

  const previewLetterObject = {
    ...(initialLetter || {}),
    id: initialLetter?.id || "ltr-draft",
    letterNumber:
      initialLetter?.letterNumber || letterNumber || "DRAFT/NO-NUMBER",
    templateName: template.name,
    title: effectiveTitle,
    userName: fieldValues.nama_pemohon || currentUser.name,
    userPosition: fieldValues.jabatan || currentUser.position || "Pemohon",
    branchName: currentUser.branchName,
    branchId: currentUser.branchId,
    status: initialLetter?.status || "draft",
    createdAt: initialLetter?.createdAt || new Date().toISOString(),
    attachments,
    imageLayout,
    includeKnownBy,
    knownByName: includeKnownBy ? knownByName : "",
    knownByPosition: includeKnownBy ? knownByPosition : "",
    allowedViewers,
    submitterSignature: submitterSignature || null,
    fieldValues: {
      ...fieldValues,
      submitterSignature: submitterSignature || null,
    },
    content: isMandiri
      ? letterContent &&
        !letterContent.includes("Sehubungan dengan kebutuhan operasional") &&
        letterContent.trim() !== "<p><br></p>" &&
        letterContent.trim() !== "<p></p>"
        ? lockLetterNumberInHtml(
            syncPerihalInHtml(letterContent, effectiveTitle),
            initialLetter?.letterNumber || letterNumber || "DRAFT/NO-NUMBER",
          )
        : buildMandiriHeaderHtml(
            initialLetter?.letterNumber || letterNumber,
            effectiveTitle,
          )
      : lockLetterNumberInHtml(
          syncPerihalInHtml(
            letterContent ||
              compileTemplateContent(template, {
                ...fieldValues,
                rincian_biaya: costItems,
              }),
            fieldValues.perihal || fieldValues.f_perihal,
          ),
          initialLetter?.letterNumber || letterNumber || "DRAFT/NO-NUMBER",
        ),
    approvalHistory: customApprovalSteps,
  };

  return (
    <div className="space-y-2">
      {/* Sticky Header Wrapper: Wizard Header & Review Action Bar */}
      <div className="sticky top-20 z-30 space-y-1.5 bg-[#dce3ec]/95 backdrop-blur-md pb-1 pt-0.5">
        {/* Top Wizard Steps Header - Gradient Banner */}
        <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-slate-900 rounded-xl px-3 py-2 sm:px-3.5 sm:py-2 text-white shadow-md border border-blue-900/40 flex flex-wrap items-center justify-between gap-2 transition-all">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 mb-0.5">
              <span className="text-[10px] text-blue-200/90 font-medium">
                Penyusunan Surat Ajuan
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-white leading-tight drop-shadow-xs">
              {effectiveTitle}
            </h2>
          </div>

          {/* Step Indicator Tabs (2 Langkah: Form Isian & Pratinjau Resmi) */}
          <div className="flex items-center gap-1 bg-black/25 backdrop-blur-md border border-white/15 p-0.5 rounded-lg text-xs font-semibold shadow-inner">
            {/* TAB 1: FORM ISIAN */}
            <button
              type="button"
              onClick={() => setActiveTab("form")}
              className={`px-3.5 py-1.5 rounded-lg transition-all duration-200 flex items-center gap-2 ${
                activeTab === "form"
                  ? "bg-emerald-500 text-white shadow-md shadow-emerald-950/40 ring-2 ring-emerald-300 font-bold"
                  : "text-blue-100 hover:text-white hover:bg-white/10"
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 transition ${
                  activeTab === "form"
                    ? "bg-white text-emerald-700 shadow-xs"
                    : "bg-white/20 text-white"
                }`}
              >
                1
              </span>
              <span className="whitespace-nowrap">Form Isian</span>
            </button>

            {/* TAB 2: PRATINJAU & REVIEW RESMI */}
            <button
              type="button"
              onClick={handleProceedToPreview}
              className={`px-3.5 py-1.5 rounded-lg transition-all duration-200 flex items-center gap-2 cursor-pointer ${
                activeTab === "preview"
                  ? "bg-gradient-to-r from-purple-500 to-indigo-500 text-white shadow-md shadow-purple-950/40 ring-2 ring-purple-300 font-bold"
                  : "text-blue-100 hover:text-white hover:bg-white/10"
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 transition ${
                  activeTab === "preview"
                    ? "bg-white text-purple-700 shadow-xs"
                    : "bg-white/20 text-white"
                }`}
              >
                2
              </span>
              <span className="whitespace-nowrap font-bold">
                Pratinjau &amp; Review Surat
              </span>
            </button>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-rose-500/90 hover:bg-rose-600 active:bg-rose-700 border border-rose-400/40 rounded-lg transition shadow-xs"
              >
                Batal
              </button>
            )}

            <button
              type="button"
              id="btn-save-draft"
              onClick={handleSaveDraft}
              className="px-3.5 py-1.5 text-xs font-bold text-white bg-white/15 hover:bg-white/25 active:bg-white/30 border border-white/20 rounded-lg transition flex items-center gap-1.5 shadow-xs backdrop-blur-xs"
              title="Simpan dokumen sebagai draf sementara"
            >
              <Save className="w-3.5 h-3.5 text-white" />
              <span>
                {initialLetter && !initialLetter.isDuplicate
                  ? "Simpan Perubahan"
                  : "Simpan Draft"}
              </span>
            </button>

            <button
              type="button"
              id="btn-submit-letter"
              onClick={handleSubmit}
              className="px-4 py-1.5 text-xs font-bold text-white bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 rounded-lg transition flex items-center gap-1.5 shadow-md shadow-emerald-950/30 border border-emerald-400/40"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {initialLetter?.status === "pending" &&
                !initialLetter.isDuplicate
                  ? "Perbarui Surat"
                  : "Kirim Ajuan"}
              </span>
            </button>
          </div>
        </div>

        {/* Banner Notifikasi Mode Ajukan Ulang / Duplikasi */}
        {initialLetter?.isDuplicate && (
          <div className="bg-sky-50 border border-sky-200 text-sky-950 px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="p-1 rounded-md bg-sky-200 text-sky-800 font-black">
                📋
              </span>
              <span>
                <strong>Mode Ajukan Ulang:</strong> Template dan format teks
                disalin dari surat{" "}
                <strong>
                  {initialLetter.duplicatedFromNumber || "sebelumnya"}
                </strong>
                . Nomor surat baru telah dibuat otomatis. Anda dapat mengedit
                isian atau teks sesuai keperluan sebelum mengirim.
              </span>
            </div>
          </div>
        )}

        {/* Top Control Bar di Halaman Review (Sticky bersama header saat preview) */}
        {activeTab === "preview" && (
          <div className="bg-white/95 backdrop-blur-md border border-slate-300 rounded-xl p-3 shadow-md flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-slate-800 flex items-center gap-2">
                <span className="p-1 rounded-md bg-purple-100 text-purple-700">
                  <Eye className="w-4 h-4" />
                </span>
                <span>Pratinjau Dokumen Resmi</span>
              </span>
              <span className="text-xs text-slate-300">&bull;</span>
              <span className="text-xs text-slate-600 hidden sm:inline font-medium">
                Periksa tampilan surat atau klik tombol edit di sebelah kanan
                untuk mengubah isi teks.
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* Tombol Edit Isi Surat (Word) */}
              <button
                type="button"
                onClick={handleOpenWordEditor}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 transition shadow-xs"
                title="Buka Editor Word Layar Penuh untuk mengubah isi surat"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Edit Isi Surat (Word)</span>
              </button>

              {/* Tombol Kelola Lampiran & Foto */}
              <button
                type="button"
                id="btn-manage-attachments"
                onClick={() => setShowAttachmentManager(true)}
                className="px-3.5 py-1.5 text-xs font-bold rounded-lg flex items-center gap-1.5 transition border bg-white border-slate-300 hover:bg-slate-50 text-slate-800 shadow-2xs hover:border-indigo-400"
                title="Buka popup modal untuk mengunggah dan mengatur foto lampiran"
              >
                <Paperclip className="w-3.5 h-3.5 text-indigo-600" />
                <span>Kelola Lampiran &amp; Foto ({attachments.length})</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* STEP 1: FORM ISIAN */}
      {activeTab === "form" && (
        <div className="bg-white border border-slate-300/80 rounded-xl p-3 sm:p-4 shadow-lg shadow-slate-900/5 space-y-3">
          {/* Baris 1: No. Surat, Keperluan / Perihal Surat, dan Form Nominal Pengajuan */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
            {/* Kolom No. Surat */}
            <div className="md:col-span-3 bg-slate-50/90 p-2.5 rounded-lg border border-slate-300 space-y-1.5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1">
                <label className="block text-xs font-extrabold text-slate-800">
                  No. Surat:
                </label>
                <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.2 rounded font-semibold">
                  Otomatis
                </span>
              </div>
              <input
                type="text"
                value={letterNumber}
                onChange={(e) => {
                  const val = e.target.value;
                  setLetterNumber(val);
                  if (letterContent) {
                    setLetterContent((prev) =>
                      lockLetterNumberInHtml(prev, val),
                    );
                  }
                }}
                placeholder="Nomor surat otomatis (dapat diubah)..."
                className="w-full font-mono font-bold text-slate-900 bg-white px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Kolom Keperluan / Perihal Surat */}
            <div className="md:col-span-6 bg-slate-50/90 p-2.5 rounded-lg border border-slate-300 space-y-1.5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-extrabold text-slate-800">
                  Keperluan / Perihal Surat{" "}
                  <span className="text-rose-600">*</span>:
                </label>
                {!isMandiri && (
                  <span className="text-[10px] bg-blue-100 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-full font-semibold">
                    Otomatis terisi
                  </span>
                )}
              </div>
              <input
                type="text"
                name="perihal"
                value={
                  fieldValues.perihal !== undefined
                    ? fieldValues.perihal
                    : fieldValues.f_perihal !== undefined
                      ? fieldValues.f_perihal
                      : !isMandiri && template?.name
                        ? template.name.toUpperCase()
                        : ""
                }
                onChange={(e) => handleFieldChange("perihal", e.target.value)}
                placeholder="Tulis Keperluan / Perihal Surat..."
                className="w-full text-xs font-bold text-slate-900 uppercase bg-white px-3 py-1.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-2xs"
              />
            </div>

            {/* Kolom Form Nominal Pengajuan (Otomatis Menentukan Jalur Persetujuan) */}
            <div className="md:col-span-3 bg-gradient-to-br from-amber-50 to-orange-50/70 p-2.5 rounded-lg border border-amber-300 space-y-1.5 flex flex-col justify-between shadow-2xs">
              <div className="flex items-center justify-between gap-1">
                <label className="block text-xs font-black text-amber-950 flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5 text-amber-600" />
                  <span>Nominal Pengajuan:</span>
                </label>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded font-extrabold ${
                    currentNominal > 0
                      ? "bg-amber-600 text-white shadow-2xs"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {currentNominal > 0 ? "Limit Aktif" : "Bebas / 0"}
                </span>
              </div>
              <div className="relative">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-900 select-none">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={nominalInputValue}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9]/g, "");
                    const num = raw ? parseInt(raw, 10) : 0;
                    setNominalInputValue(
                      raw ? num.toLocaleString("id-ID") : "",
                    );
                    handleFieldChange("nominal_pengajuan", num);
                  }}
                  placeholder="0 (Tanpa limit nominal)"
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-mono font-bold text-xs text-slate-900 shadow-inner focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>
          </div>

          {/* Dynamic Form Fields */}
          {template.fields?.filter((f) => {
            const n = (f.name || "").toLowerCase();
            const l = (f.label || "").toLowerCase();
            if (
              isMandiri &&
              (n === "tujuan" ||
                l.includes("tujuan") ||
                n === "ringkasan" ||
                l.includes("pokok isi") ||
                n === "perihal" ||
                f.id === "f_perihal")
            ) {
              return false;
            }

            // HILANGKAN Uraian Pengajuan / Ringkasan
            if (
              n === "ringkasan" ||
              l.includes("ringkasan") ||
              n === "uraian_pengajuan" ||
              l.includes("uraian pengajuan") ||
              (n === "uraian" && f.type !== "table_costs") ||
              (l === "uraian" && f.type !== "table_costs")
            ) {
              return false;
            }

            // Keperluan / Perihal: jika template biasa, otomatis sesuai judul template
            if (
              n === "keperluan" ||
              l === "keperluan" ||
              l.includes("keperluan") ||
              n === "perihal" ||
              n === "f_perihal" ||
              l.includes("perihal")
            ) {
              return false;
            }

            // Nama pemohon otomatis dari akun
            if (n === "nama_pemohon" || l.includes("nama pemohon")) {
              return false;
            }

            return true;
          }).length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {template.fields
                ?.filter((f) => {
                  const n = (f.name || "").toLowerCase();
                  const l = (f.label || "").toLowerCase();
                  if (
                    isMandiri &&
                    (n === "tujuan" ||
                      l.includes("tujuan") ||
                      n === "ringkasan" ||
                      l.includes("pokok isi") ||
                      n === "perihal" ||
                      f.id === "f_perihal")
                  ) {
                    return false;
                  }

                  // HILANGKAN Uraian Pengajuan / Ringkasan
                  if (
                    n === "ringkasan" ||
                    l.includes("ringkasan") ||
                    n === "uraian_pengajuan" ||
                    l.includes("uraian pengajuan") ||
                    (n === "uraian" && f.type !== "table_costs") ||
                    (l === "uraian" && f.type !== "table_costs")
                  ) {
                    return false;
                  }

                  // Keperluan / Perihal: jika template biasa, otomatis sesuai judul template
                  if (
                    n === "keperluan" ||
                    l === "keperluan" ||
                    l.includes("keperluan") ||
                    n === "perihal" ||
                    n === "f_perihal" ||
                    l.includes("perihal")
                  ) {
                    return false;
                  }

                  // Nama pemohon otomatis dari akun
                  if (n === "nama_pemohon" || l.includes("nama pemohon")) {
                    return false;
                  }

                  return true;
                })
                .map((field) => {
                  const cleanLabel = (field.label || "")
                    .replace(/\*+$/, "")
                    .trim();
                  if (field.type === "table_costs") {
                    return (
                      <div
                        key={field.id}
                        className="md:col-span-2 space-y-1.5 pt-0.5"
                      >
                        <div className="flex justify-between items-center">
                          <label className="block text-xs font-extrabold text-slate-900">
                            {cleanLabel}{" "}
                            {field.required && (
                              <span className="text-rose-600 font-bold">*</span>
                            )}
                          </label>
                          <button
                            type="button"
                            onClick={addCostRow}
                            className="text-xs text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-1 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-lg border border-emerald-300 transition shadow-2xs"
                          >
                            <Plus className="w-3 h-3" />
                            Tambah Baris
                          </button>
                        </div>

                        <div className="border border-slate-300 rounded-lg overflow-hidden shadow-2xs bg-white">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-100 border-b border-slate-300 text-slate-800">
                              <tr>
                                <th className="py-1.5 px-2.5 text-left w-10 font-bold text-xs">
                                  No
                                </th>
                                <th className="py-1.5 px-2.5 text-left font-bold text-xs">
                                  Uraian Kebutuhan
                                </th>
                                <th className="py-1.5 px-2.5 text-right w-40 font-bold text-xs">
                                  Estimasi (Rp)
                                </th>
                                <th className="py-1.5 px-2.5 text-center w-10 font-bold text-xs">
                                  Aksi
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {costItems.map((item, idx) => (
                                <tr key={idx} className="hover:bg-slate-50/80">
                                  <td className="py-1.5 px-2.5 text-center text-slate-500 font-mono text-xs">
                                    {idx + 1}
                                  </td>
                                  <td className="py-1 px-2.5">
                                    <input
                                      type="text"
                                      value={item.item}
                                      onChange={(e) =>
                                        updateCostRow(
                                          idx,
                                          "item",
                                          e.target.value,
                                        )
                                      }
                                      placeholder="Uraian pengeluaran"
                                      className="w-full bg-transparent border-0 border-b border-slate-200 focus:border-emerald-600 focus:ring-0 p-0.5 text-slate-900 font-medium text-xs"
                                    />
                                  </td>
                                  <td className="py-1 px-2.5">
                                    <input
                                      type="number"
                                      value={item.amount || ""}
                                      onChange={(e) =>
                                        updateCostRow(
                                          idx,
                                          "amount",
                                          e.target.value,
                                        )
                                      }
                                      placeholder="0"
                                      className="w-full text-right bg-transparent border-0 border-b border-slate-200 focus:border-emerald-600 focus:ring-0 p-0.5 text-slate-900 font-mono font-bold text-xs"
                                    />
                                  </td>
                                  <td className="py-1 px-2.5 text-center">
                                    <button
                                      type="button"
                                      onClick={() => removeCostRow(idx)}
                                      className="text-slate-400 hover:text-rose-600 p-0.5 rounded-md hover:bg-rose-50 transition"
                                      title="Hapus baris"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot className="bg-slate-50 font-bold border-t border-slate-300">
                              <tr>
                                <td
                                  colSpan="2"
                                  className="py-1.5 px-2.5 text-right text-slate-800 text-xs uppercase tracking-wider"
                                >
                                  TOTAL BIAYA:
                                </td>
                                <td className="py-1.5 px-2.5 text-right text-emerald-700 font-mono text-xs font-extrabold">
                                  Rp {formatRupiah(totalCost)}
                                </td>
                                <td></td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    );
                  }

                  const isFullWidth =
                    field.type === "textarea" ||
                    (isMandiri &&
                      (field.name === "perihal" || field.id === "f_perihal"));

                  return (
                    <div
                      key={field.id}
                      className={isFullWidth ? "md:col-span-2" : ""}
                    >
                      <label className="block text-[11px] font-extrabold text-slate-900 mb-1">
                        {cleanLabel}{" "}
                        {field.required && (
                          <span className="text-rose-600 font-bold">*</span>
                        )}
                      </label>

                      {field.type === "textarea" ? (
                        <textarea
                          name={field.name}
                          rows={2}
                          value={fieldValues[field.name] || ""}
                          onChange={(e) =>
                            handleFieldChange(field.name, e.target.value)
                          }
                          placeholder={field.placeholder || ""}
                          className="w-full text-xs p-2 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 font-medium shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition leading-relaxed"
                        />
                      ) : field.type === "select" ? (
                        <SearchableSelect
                          size="sm"
                          value={fieldValues[field.name] || ""}
                          onChange={(val) => handleFieldChange(field.name, val)}
                          placeholder={`-- Pilih ${cleanLabel} --`}
                          options={(field.options || []).map((opt) => ({
                            value: opt,
                            label: opt,
                          }))}
                          isClearable
                        />
                      ) : (
                        <input
                          id={
                            field.name === "perihal" || field.id === "f_perihal"
                              ? "field-perihal-input"
                              : undefined
                          }
                          name={field.name}
                          type={
                            field.type === "number"
                              ? "number"
                              : field.type === "date"
                                ? "date"
                                : "text"
                          }
                          value={fieldValues[field.name] || ""}
                          onChange={(e) =>
                            handleFieldChange(field.name, e.target.value)
                          }
                          placeholder={field.placeholder || ""}
                          className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 font-medium shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition"
                        />
                      )}
                    </div>
                  );
                })}
            </div>
          )}

          {/* Kolom Berdampingan: Tanda Tangan Mengetahui (Kiri) & Jalur Persetujuan (Kanan) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-start">
            {/* SISI KIRI: Konfigurasi Tanda Tangan Pihak Mengetahui */}
            <div className="space-y-2 p-2.5 sm:p-3 bg-slate-50/90 border border-slate-300 rounded-lg shadow-2xs h-full">
              <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-slate-200">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="p-0.5 rounded-md bg-indigo-100 text-indigo-700">
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  </div>
                  <span className="text-xs font-extrabold text-slate-900 truncate">
                    Tanda Tangan "Mengetahui"
                  </span>
                  {isUserOM && (
                    <span className="text-[10px] text-amber-700 bg-amber-100 font-bold px-1.5 py-0.5 rounded ml-1 border border-amber-300 shrink-0">
                      Wajib OM
                    </span>
                  )}
                  {isUserSMM && (
                    <span className="text-[10px] text-slate-600 bg-slate-200/80 font-medium px-1.5 py-0.5 rounded ml-1 shrink-0">
                      Opsional SMM
                    </span>
                  )}
                </div>

                {/* Toggle Switch */}
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={includeKnownBy}
                    onChange={(e) => setIncludeKnownBy(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600 shadow-inner"></div>
                  <span className="ml-2 text-xs font-bold text-slate-800">
                    {includeKnownBy ? "Sertakan" : "Tanpa Mengetahui"}
                  </span>
                </label>
              </div>

              {/* Jika Toggle Aktif: Pilih User Yang Mengetahui */}
              {includeKnownBy ? (
                <div className="pt-1 animate-fadeIn">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Pilih Pejabat Mengetahui
                      <span className="text-rose-600">*</span>:
                    </label>
                    <SearchableSelect
                      size="sm"
                      value={
                        users.find(
                          (u) =>
                            u.name === knownByName &&
                            u.branchId === currentUser?.branchId,
                        )?.id
                          ? String(
                              users.find(
                                (u) =>
                                  u.name === knownByName &&
                                  u.branchId === currentUser?.branchId,
                              ).id,
                            )
                          : ""
                      }
                      placeholder={`-- Pilih Manager ${currentUser?.branchName || "Cabang"} --`}
                      options={users
                        .filter((u) => {
                          if (u.branchId !== currentUser?.branchId)
                            return false;
                          // Jangan tampilkan akun pemohon sendiri sebagai pilihan pejabat mengetahui
                          if (
                            String(u.id) === String(currentUser?.id) ||
                            u.name?.toLowerCase() ===
                              currentUser?.name?.toLowerCase()
                          ) {
                            return false;
                          }
                          const pos = (
                            u.position ||
                            u.roleLabel ||
                            ""
                          ).toUpperCase();
                          const isManager =
                            pos.includes("MANAGER") ||
                            pos.includes("MANAJER") ||
                            ["J05", "J07", "J08"].includes(u.kodeJabatan);
                          return isManager;
                        })
                        .map((u) => ({
                          value: String(u.id),
                          label: u.name,
                          sublabel: `${u.position || u.roleLabel || "Manager"} • ${u.branchName || currentUser?.branchName}`,
                          group: `Manager (${currentUser?.branchName || "Cabang Aktif"})`,
                        }))}
                      onChange={(val) => {
                        if (!val) {
                          setKnownByName("");
                          setKnownByPosition("");
                          return;
                        }
                        const foundU = users.find(
                          (u) => String(u.id) === String(val),
                        );
                        if (foundU) {
                          setKnownByName(foundU.name);
                          setKnownByPosition(
                            foundU.position || foundU.roleLabel || "Manager",
                          );
                        }
                      }}
                      isClearable
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 italic pt-1">
                  Surat tidak mencantumkan tanda tangan pihak "Mengetahui".
                </p>
              )}
            </div>

            {/* SISI KANAN: Jalur Pejabat Penyetuju */}
            <div
              id="approval-steps-section"
              className="space-y-2 p-2.5 sm:p-3 bg-slate-50/90 border border-slate-300 rounded-lg shadow-2xs h-full"
            >
              <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-slate-200">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="p-0.5 rounded-md bg-indigo-100 text-indigo-700">
                    <Users className="w-3.5 h-3.5 shrink-0" />
                  </div>
                  <span className="text-xs font-extrabold text-slate-900 truncate">
                    Jalur Persetujuan
                    <span className="text-rose-600 font-bold">*</span>
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Status Limit Nominal */}
                  {currentNominal > 0 ? (
                    <div className="px-2 py-0.5 text-xs font-bold text-amber-900 bg-amber-100 border border-amber-300 rounded-lg flex items-center gap-1 shadow-2xs">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                      <span>
                        Ajuan: Rp{" "}
                        {Number(currentNominal).toLocaleString("id-ID")}
                      </span>
                    </div>
                  ) : (
                    <div className="px-2 py-0.5 text-xs font-medium text-slate-500 bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                      <span>Tanpa Limit</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowNominalMatrixModal(true)}
                    className="p-1 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded border border-slate-200 transition cursor-pointer"
                    title="Lihat Tabel Pedoman Limit Nominal Otorisasi"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const defaultSteps = (
                        template?.approvalSteps || [
                          { step: 1, approverRole: "Kepala Cabang" },
                        ]
                      ).map((s) => ({
                        step: s.step,
                        approverRole: s.approverRole || s.title,
                        kodeJabatan: s.kodeJabatan || null,
                        specificUserId: s.specificUserId || null,
                        specificUserName: s.specificUserName || null,
                        assignmentType:
                          s.assignmentType ||
                          (s.specificUserId ? "user" : "role"),
                        approverName: s.approverName || null,
                        maxAmount:
                          s.maxAmount !== undefined ? s.maxAmount : null,
                        status: "pending",
                        notes: "",
                        date: null,
                      }));
                      const withTiers = ensureTiersForNominal(
                        defaultSteps,
                        currentNominal,
                        currentBranch,
                        users,
                      );
                      setCustomApprovalSteps(withTiers);
                    }}
                    className="px-2 py-1 text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition shadow-2xs cursor-pointer"
                    title="Kembalikan ke settingan default template"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextStepNum = customApprovalSteps.length + 1;
                      setCustomApprovalSteps([
                        ...customApprovalSteps,
                        {
                          step: nextStepNum,
                          approverRole: "Pimpinan Terkait",
                          kodeJabatan: null,
                          specificUserId: null,
                          specificUserName: null,
                          assignmentType: "role",
                          approverName: null,
                          maxAmount: null,
                          status: "pending",
                          notes: "",
                          date: null,
                        },
                      ]);
                    }}
                    className="px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-100 hover:bg-indigo-200 rounded-lg border border-indigo-300 transition flex items-center gap-1 shadow-2xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah</span>
                  </button>
                </div>
              </div>

              {/* List Tingkat Persetujuan yang bisa diedit */}
              <div className="space-y-2.5">
                {customApprovalSteps.map((step, idx) => {
                  const isStepBypassed = Boolean(
                    currentNominal > 0 && idx >= activeApprovalSteps.length,
                  );
                  const isFinalActiveStep = Boolean(
                    currentNominal > 0 &&
                    idx === activeApprovalSteps.length - 1,
                  );

                  const handleUserSelect = (userId) => {
                    const updated = [...customApprovalSteps];
                    if (!userId) {
                      updated[idx].specificUserId = null;
                      updated[idx].specificUserName = null;
                      updated[idx].assignmentType = "role";
                    } else {
                      const u = users.find(
                        (usr) => String(usr.id) === String(userId),
                      );
                      if (u) {
                        updated[idx].specificUserId = String(u.id);
                        updated[idx].specificUserName = u.name;
                        updated[idx].assignmentType = "user";
                        updated[idx].approverRole =
                          u.position || u.roleLabel || "Pejabat";
                      }
                    }
                    setCustomApprovalSteps(updated);
                  };

                  const removeStep = () => {
                    if (customApprovalSteps.length <= 1) {
                      notify.warning(
                        "Peringatan",
                        "Surat harus memiliki minimal 1 pejabat penyetuju.",
                      );
                      return;
                    }
                    const filtered = customApprovalSteps
                      .filter((_, i) => i !== idx)
                      .map((s, i) => ({
                        ...s,
                        step: i + 1,
                      }));
                    setCustomApprovalSteps(filtered);
                  };

                  const isUnselected =
                    !isStepBypassed &&
                    !step.specificUserId &&
                    !step.approverName;

                  return (
                    <div
                      key={idx}
                      className={`p-1.5 rounded-lg transition shadow-2xs ${
                        isStepBypassed
                          ? "bg-slate-100/90 border border-dashed border-slate-300 opacity-60"
                          : isUnselected
                            ? "bg-white border border-amber-400 bg-amber-50/20 ring-1 ring-amber-300/60"
                            : "bg-white border border-slate-300 hover:border-indigo-400"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <div
                          className={`w-5 h-5 rounded-md font-extrabold text-[10px] flex items-center justify-center shrink-0 ${
                            isStepBypassed
                              ? "bg-slate-400 text-white"
                              : "bg-indigo-600 text-white"
                          }`}
                          title={`Tingkat #${idx + 1}`}
                        >
                          {idx + 1}
                        </div>

                        {isStepBypassed ? (
                          <div className="flex-1 min-w-0 flex items-center justify-between text-xs py-1 px-1">
                            <span className="font-semibold text-slate-500 truncate">
                              {step.approverRole ||
                                step.specificUserName ||
                                "Pejabat Penyetuju"}
                            </span>
                            <span className="text-[10px] bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full font-bold">
                              Dilewati (Nominal di bawah limit)
                            </span>
                          </div>
                        ) : (
                          <div className="flex-1 min-w-0">
                            {(isFinalActiveStep || currentNominal > 0) && (
                              <div className="flex items-center justify-end gap-1 mb-0.5">
                                {isFinalActiveStep && (
                                  <span className="text-[9px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-1.5 py-0.2 rounded font-extrabold">
                                    Pengesahan Akhir
                                  </span>
                                )}
                                {currentNominal > 0 && (
                                  <input
                                    type="number"
                                    value={step.maxAmount ?? ""}
                                    onChange={(e) => {
                                      const val =
                                        e.target.value === ""
                                          ? null
                                          : Number(e.target.value);
                                      const updated = [...customApprovalSteps];
                                      updated[idx].maxAmount = val;
                                      setCustomApprovalSteps(updated);
                                    }}
                                    placeholder="Limit: Rp (Kosong = Bebas)"
                                    className="w-28 px-1 py-0.2 bg-amber-50 border border-amber-300 rounded text-[9px] font-mono text-slate-800 focus:bg-white focus:ring-1 focus:ring-amber-500 outline-none"
                                    title="Batas nominal maksimal untuk tingkat ini (kosongkan jika tanpa batas / tingkat tertinggi)"
                                  />
                                )}
                              </div>
                            )}
                            <SearchableSelect
                              size="sm"
                              value={step.specificUserId || ""}
                              onChange={(val) => handleUserSelect(val)}
                              placeholder="-- Pilih Pejabat Penyetuju (Wajib) --"
                              options={users
                                .filter((u) => {
                                  if (u.branchId !== "PST") return false;
                                  const pos = (
                                    u.position ||
                                    u.roleLabel ||
                                    ""
                                  ).toUpperCase();
                                  const isMgrOrDir =
                                    pos.includes("MANAGER") ||
                                    pos.includes("MANAJER") ||
                                    pos.includes("DIREKTUR") ||
                                    pos.includes("DIRECTOR") ||
                                    [
                                      "J01",
                                      "J02",
                                      "J03",
                                      "J05",
                                      "J07",
                                      "J08",
                                    ].includes(u.kodeJabatan);
                                  return isMgrOrDir;
                                })
                                .map((u) => ({
                                  value: String(u.id),
                                  label: u.name,
                                  sublabel:
                                    u.position || u.roleLabel || "Pejabat",
                                  group: "Pejabat Direksi & Manajemen Pusat",
                                }))}
                              isClearable
                            />
                          </div>
                        )}

                        {!isStepBypassed && customApprovalSteps.length > 1 && (
                          <button
                            type="button"
                            onClick={removeStep}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition shrink-0"
                            title="Hapus tingkat persetujuan ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Hak Akses Tambahan / Tembusan */}
          <div className="p-2.5 sm:p-3 bg-slate-50/90 border border-slate-300 rounded-lg space-y-1.5 shadow-2xs">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="p-0.5 rounded-md bg-indigo-100 text-indigo-700">
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                </div>
                <span className="text-xs font-extrabold text-slate-900 truncate">
                  Hak Akses / Tembusan (
                  {
                    allowedViewers.filter(
                      (v) =>
                        !autoCheckedUserIds.has(String(v.userId || v.id || v)),
                    ).length
                  }{" "}
                  User Tambahan)
                </span>
                <span className="text-[10px] text-slate-500 hidden sm:inline font-medium">
                  (Pilih user tambahan yang berhak membaca surat ini)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowViewerModal(true)}
                className="px-2 py-0.5 text-[11px] font-bold text-indigo-700 bg-white border border-indigo-300 hover:bg-indigo-50 rounded-md transition flex items-center gap-1 shadow-2xs shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Tambah / Pilih Pembaca</span>
              </button>
            </div>

            {/* Hanya tampilkan user tambahan manual di luar, user auto-checklist disembunyikan sesuai preferensi */}
            {(() => {
              const manualViewers = allowedViewers.filter(
                (v) => !autoCheckedUserIds.has(String(v.userId || v.id || v)),
              );

              if (manualViewers.length > 0) {
                return (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {manualViewers.map((viewer, vIdx) => {
                      const uId =
                        viewer.userId ||
                        (typeof viewer === "object" ? viewer.id : viewer);
                      const uName = viewer.userName || viewer.name || "User";
                      const uPos = viewer.position || viewer.roleLabel || "";
                      return (
                        <span
                          key={vIdx}
                          className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-slate-300 text-slate-900 rounded-full text-xs shadow-2xs group"
                        >
                          <User className="w-3.5 h-3.5 text-indigo-600" />
                          <span className="font-bold text-slate-900">
                            {uName}
                          </span>
                          {uPos && (
                            <span className="text-[10px] text-slate-500">
                              ({uPos})
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setAllowedViewers(
                                allowedViewers.filter(
                                  (item) =>
                                    String(item.userId || item.id || item) !==
                                    String(uId),
                                ),
                              );
                            }}
                            className="hover:text-rose-600 ml-1 p-0.5 text-slate-400 rounded-full hover:bg-rose-50 transition"
                            title="Hapus dari tembusan"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                );
              }

              return (
                <p className="text-xs text-slate-500 italic">
                  Belum ada pembaca tambahan yang dipilih secara manual. Klik
                  tombol di atas jika ingin menambahkan tembusan khusus.
                </p>
              );
            })()}
          </div>

          {/* Action Buttons Step 1 */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <div className="text-xs font-medium text-slate-600 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Isian form akan otomatis disusun ke lembar pratinjau surat
                resmi.
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleProceedToPreview}
                className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 active:from-emerald-800 active:to-teal-800 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center gap-2 transition shadow-lg shadow-emerald-600/30 ring-1 ring-white/20"
              >
                <span>Lanjut ke Review Surat</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: PRATINJAU & REVIEW RESMI DOKUMEN */}
      {activeTab === "preview" && (
        <div className="space-y-4">
          {/* Modal Kelola Lampiran & Foto (Popup Dialog) */}
          {showAttachmentManager && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
                {/* Header Modal Lampiran */}
                <div className="p-3.5 sm:p-4 bg-gradient-to-r from-blue-700 via-indigo-700 to-slate-900 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
                      <Paperclip className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold leading-tight">
                        Kelola Berkas Lampiran &amp; Foto Surat
                      </h3>
                      <p className="text-[11px] text-blue-200">
                        Unggah gambar, nota, excel, pdf, dan atur tata letak
                        gambar pada halaman lampiran
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAttachmentManager(false)}
                    className="p-1 rounded-lg hover:bg-white/20 text-white/80 hover:text-white transition"
                    title="Tutup Modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Body Modal Lampiran (Scrollable) */}
                <div className="p-4 overflow-y-auto space-y-4 flex-1">
                  <AttachmentUploader
                    attachments={attachments}
                    onChange={setAttachments}
                  />
                </div>

                {/* Footer Modal Lampiran */}
                <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
                  <span className="text-xs text-slate-600">
                    Total Berkas Lampiran:{" "}
                    <strong className="text-indigo-600">
                      {attachments.length}
                    </strong>{" "}
                    file
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAttachmentManager(false)}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-xs rounded-lg transition flex items-center gap-1.5 shadow-xs"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Selesai &amp; Simpan Pengaturan</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Lembar Dokumen Surat (Halaman 1, 2, 3) */}
          <LetterDocumentView
            letter={previewLetterObject}
            isBuilderPreview={true}
            onUpdateImageLayout={(newLayout) => setImageLayout(newLayout)}
          />
        </div>
      )}

      {/* FULLSCREEN MICROSOFT WORD MODE */}
      {isWordFullscreen && (
        <RichEditor
          value={letterContent}
          onChange={setLetterContent}
          availableVariables={availableVariables}
          letterNumber={letterNumber}
          perihal={
            effectiveTitle || fieldValues.perihal || fieldValues.f_perihal || ""
          }
          submitterName={currentUser?.name || fieldValues.nama_pemohon || ""}
          submitterPosition={currentUser?.position || fieldValues.jabatan || ""}
          isFullscreen={true}
          onSave={handleSaveDraft}
          onClose={() => {
            setIsWordFullscreen(false);
            setActiveTab("preview");
          }}
        />
      )}

      {/* MODAL PILIH PEMBACA / TEMBUSAN (CHECKLIST URUT CABANG & JABATAN) */}
      {showViewerModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="p-3.5 sm:p-4 bg-gradient-to-r from-indigo-700 via-indigo-800 to-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
                  <Users className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold leading-tight">
                    Pilih Pembaca &amp; Tembusan Surat
                  </h3>
                  <p className="text-[11px] text-indigo-200">
                    Beri centang pada user yang berhak melihat dan membaca surat
                    ini
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowViewerModal(false)}
                className="p-1 rounded-lg hover:bg-white/20 text-white/80 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Toolbar: Search */}
            <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={viewerSearchQuery}
                  onChange={(e) => setViewerSearchQuery(e.target.value)}
                  placeholder="Cari nama atau jabatan di Kantor Pusat..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800"
                />
              </div>
              <div className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 bg-indigo-50 border border-indigo-200 rounded-lg text-[11px] font-semibold text-indigo-700">
                <span>🏢 Khusus Kantor Pusat</span>
              </div>
            </div>

            {/* Modal Body: List Users Grouped by Branch & Sorted by Jabatan */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3 divide-y divide-slate-100">
              {(() => {
                // Filter users: HANYA KANTOR PUSAT & yang memiliki jabatan valid
                const q = viewerSearchQuery.toLowerCase().trim();
                const filtered = users.filter((u) => {
                  // Khusus Kantor Pusat saja
                  const isPusat =
                    u.branchId === "PST" ||
                    (u.branchName &&
                      u.branchName.toLowerCase().includes("pusat"));
                  if (!isPusat) return false;

                  // Hilangkan user yang tidak memiliki jabatan atau vacant
                  const pos = (u.position || "").trim();
                  if (
                    !pos ||
                    pos === "-" ||
                    pos.toLowerCase().includes("vacant") ||
                    pos.toLowerCase().includes("nonsales")
                  ) {
                    return false;
                  }

                  if (!q) return true;
                  const matchName = (u.name || "").toLowerCase().includes(q);
                  const matchPos = (u.position || u.roleLabel || "")
                    .toLowerCase()
                    .includes(q);
                  return matchName || matchPos;
                });

                if (filtered.length === 0) {
                  return (
                    <div className="text-center py-10 text-slate-400 text-xs">
                      Tidak ditemukan akun user yang sesuai kriteria pencarian.
                    </div>
                  );
                }

                // Group by Branch
                const branchOrder = [
                  "PST",
                  "BDG",
                  "TSM",
                  "CRB",
                  "BGR",
                  "SKB",
                  "PWK",
                  "BTN",
                  "TGR",
                  "BKI",
                  "PWT",
                  "SMR",
                  "KLT",
                  "SBY",
                  "MLG",
                ];
                const grouped = {};
                filtered.forEach((u) => {
                  const bKey = u.branchId || "LAINNYA";
                  if (!grouped[bKey]) grouped[bKey] = [];
                  grouped[bKey].push(u);
                });

                // Role hierarchy sorting
                const getJabatanRank = (u) => {
                  const kode = (u.kodeJabatan || "").toUpperCase();
                  const pos = (u.position || u.roleLabel || "").toUpperCase();
                  if (kode === "J01" || pos.includes("DIREKTUR")) return 1;
                  if (
                    kode === "J02" ||
                    pos.includes("GENERAL MANAGER") ||
                    pos.includes("GM")
                  )
                    return 2;
                  if (kode === "J03" || pos.includes("REGIONAL")) return 3;
                  if (
                    kode === "J05" ||
                    kode === "J07" ||
                    kode === "J08" ||
                    pos.includes("MANAGER") ||
                    pos.includes("MANAJER")
                  )
                    return 4;
                  if (
                    kode === "J12" ||
                    pos.includes("SUPERVISOR") ||
                    pos.includes("SPV")
                  )
                    return 5;
                  if (
                    kode === "J27" ||
                    pos.includes("IT") ||
                    pos.includes("ADMIN SISTEM")
                  )
                    return 6;
                  if (kode === "J26" || pos.includes("CRM")) return 7;
                  if (kode === "J14" || pos.includes("ADMIN")) return 8;
                  if (kode === "J13" || pos.includes("STAFF")) return 9;
                  return 10;
                };

                const sortedBranchKeys = Object.keys(grouped).sort((a, b) => {
                  const idxA = branchOrder.indexOf(a);
                  const idxB = branchOrder.indexOf(b);
                  if (idxA !== -1 && idxB !== -1) return idxA - idxB;
                  if (idxA !== -1) return -1;
                  if (idxB !== -1) return 1;
                  return a.localeCompare(b);
                });

                return sortedBranchKeys.map((bKey) => {
                  const branchUsers = grouped[bKey].sort((a, b) => {
                    const rankDiff = getJabatanRank(a) - getJabatanRank(b);
                    if (rankDiff !== 0) return rankDiff;
                    return (a.name || "").localeCompare(b.name || "");
                  });
                  const bName =
                    branchUsers[0]?.branchName ||
                    (bKey === "PST" ? "Kantor Pusat" : `Cabang ${bKey}`);

                  // Check if all in this branch are selected
                  const allSelectedInBranch = branchUsers.every((bu) =>
                    allowedViewers.some(
                      (v) => String(v.userId || v.id || v) === String(bu.id),
                    ),
                  );

                  const toggleAllBranch = () => {
                    setAllowedViewers((prev) => {
                      const cur = prev || [];
                      if (allSelectedInBranch) {
                        const branchUserIds = new Set(
                          branchUsers
                            .filter(
                              (bu) => !autoCheckedUserIds.has(String(bu.id)),
                            )
                            .map((bu) => String(bu.id)),
                        );
                        return cur.filter(
                          (v) =>
                            !branchUserIds.has(String(v.userId || v.id || v)),
                        );
                      } else {
                        const existingIds = new Set(
                          cur.map((v) => String(v.userId || v.id || v)),
                        );
                        const additions = branchUsers
                          .filter((bu) => !existingIds.has(String(bu.id)))
                          .map((bu) => ({
                            userId: String(bu.id),
                            userName: bu.name,
                            position: bu.position || bu.roleLabel || "Pejabat",
                            branchId: bu.branchId,
                          }));
                        return [...cur, ...additions];
                      }
                    });
                  };

                  return (
                    <div key={bKey} className="pt-2 first:pt-0">
                      {/* Branch Header with Select All button */}
                      <div className="flex items-center justify-between pb-1 px-1">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <Building className="w-3.5 h-3.5 text-indigo-600" />
                          <span>{bName}</span>
                          <span className="text-[10px] font-normal text-slate-500">
                            ({branchUsers.length} Akun)
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={toggleAllBranch}
                          className="text-[10px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                        >
                          {allSelectedInBranch
                            ? "Batal Pilih Semua"
                            : "Pilih Semua Cabang Ini"}
                        </button>
                      </div>

                      {/* User Items */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
                        {branchUsers.map((u) => {
                          const isAutoChecked = autoCheckedUserIds.has(
                            String(u.id),
                          );
                          const isChecked = allowedViewers.some(
                            (v) =>
                              String(v.userId || v.id || v) === String(u.id),
                          );

                          const handleToggleUser = () => {
                            if (isAutoChecked) return; // Disabled / terkunci otomatis
                            setAllowedViewers((prev) => {
                              const cur = prev || [];
                              const alreadyChecked = cur.some(
                                (v) =>
                                  String(v.userId || v.id || v) ===
                                  String(u.id),
                              );
                              if (alreadyChecked) {
                                return cur.filter(
                                  (v) =>
                                    String(v.userId || v.id || v) !==
                                    String(u.id),
                                );
                              } else {
                                return [
                                  ...cur,
                                  {
                                    userId: String(u.id),
                                    userName: u.name,
                                    position:
                                      u.position || u.roleLabel || "Pejabat",
                                    branchId: u.branchId,
                                  },
                                ];
                              }
                            });
                          };

                          return (
                            <label
                              key={u.id}
                              className={`flex items-start gap-2 p-2 rounded-lg border transition select-none ${
                                isAutoChecked
                                  ? "bg-slate-100/90 border-slate-300 opacity-75 cursor-not-allowed"
                                  : isChecked
                                    ? "bg-indigo-50/70 border-indigo-300 ring-1 ring-indigo-200 cursor-pointer"
                                    : "bg-white border-slate-200 hover:bg-slate-50 cursor-pointer"
                              }`}
                              title={
                                isAutoChecked
                                  ? "Akun ini otomatis terchecklist oleh sistem (Terkunci)"
                                  : ""
                              }
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={isAutoChecked}
                                onChange={handleToggleUser}
                                className={`mt-0.5 w-3.5 h-3.5 rounded border-slate-300 ${
                                  isAutoChecked
                                    ? "text-slate-400 bg-slate-200 cursor-not-allowed opacity-80"
                                    : "text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                }`}
                              />
                              <div className="flex-1 min-w-0">
                                <div className="text-xs font-bold text-slate-800 truncate flex items-center gap-1.5">
                                  <span>{u.name}</span>
                                  {isAutoChecked && (
                                    <span className="text-[9px] font-semibold px-1 py-0.2 bg-slate-200 text-slate-600 rounded">
                                      Default
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500 truncate flex items-center gap-1">
                                  <span className="font-semibold text-indigo-600">
                                    {u.position || u.roleLabel || "Pejabat"}
                                  </span>
                                  <span>&bull;</span>
                                  <span>{u.kodeJabatan || "-"}</span>
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
              <span className="text-xs text-slate-600">
                Terpilih:{" "}
                <strong className="text-indigo-600">
                  {allowedViewers.length}
                </strong>{" "}
                pembaca
              </span>
              <button
                type="button"
                onClick={() => setShowViewerModal(false)}
                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-xs rounded-lg transition flex items-center gap-1.5 shadow-xs"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Selesai Memilih</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Matriks Batas Nominal Persetujuan (Khusus Surat Ajuan Mandiri) */}
      {showNominalMatrixModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden animate-scaleUp">
            {/* Modal Header */}
            <div className="bg-[#1e293b] text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-400/30 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm sm:text-base leading-tight">
                    Matriks Batas Nominal Persetujuan
                  </h3>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Standar Otorisasi &amp; Strata Pejabat Penyetuju
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNominalMatrixModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 space-y-3.5 bg-slate-50">
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-[#0f172a] text-white text-[11px] font-extrabold uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3.5 border-r border-slate-700">
                        JABATAN
                      </th>
                      <th className="py-2.5 px-3.5 text-right border-r border-slate-700">
                        MINIMAL
                      </th>
                      <th className="py-2.5 px-3.5 text-right">MAKSIMAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    <tr className="hover:bg-slate-50 transition">
                      <td className="py-2.5 px-3.5 font-bold text-slate-900 border-r border-slate-200">
                        DIREKTUR
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-700 border-r border-slate-200">
                        5.000.000
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-black text-indigo-700">
                        TIDAK TERBATAS
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50 transition">
                      <td className="py-2.5 px-3.5 font-bold text-slate-900 border-r border-slate-200">
                        WAKIL DIREKTUR
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-700 border-r border-slate-200">
                        2.000.000
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-900">
                        5.000.000
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50 transition">
                      <td className="py-2.5 px-3.5 font-bold text-slate-900 border-r border-slate-200">
                        PEMBELIAN
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-700 border-r border-slate-200">
                        1.000.000
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-900">
                        2.000.000
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50 transition">
                      <td className="py-2.5 px-3.5 font-bold text-slate-900 border-r border-slate-200">
                        RSM &amp; NSM
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-700 border-r border-slate-200">
                        500.000
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-900">
                        1.000.000
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50 transition">
                      <td className="py-2.5 px-3.5 font-bold text-slate-900 border-r border-slate-200">
                        ALL HEAD DEPT.
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-700 border-r border-slate-200">
                        300.000
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-900">
                        500.000
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50 transition bg-emerald-50/40">
                      <td className="py-2.5 px-3.5 font-bold text-slate-900 border-r border-slate-200">
                        CABANG
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-700 border-r border-slate-200">
                        -
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-emerald-700">
                        300.000
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500 italic">
                * Gunakan matriks batas nominal di atas sebagai rujukan dalam
                menentukan pejabat penyetuju yang berwenang menandatangani surat
                pengajuan mandiri ini.
              </p>
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-white border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowNominalMatrixModal(false)}
                className="px-4 py-1.5 text-xs font-bold text-white bg-slate-800 hover:bg-slate-900 rounded-lg transition cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
