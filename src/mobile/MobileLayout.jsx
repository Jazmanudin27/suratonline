import React, { useState, useEffect } from "react";
import MobileHeader from "./MobileHeader";
import MobileBottomNav from "./MobileBottomNav";
import MobileDashboard from "./MobileDashboard";
import MobileLetterList from "./MobileLetterList";
import MobileApproverInbox from "./MobileApproverInbox";
import MobileProfile from "./MobileProfile";
import MobileProductList from "./MobileProductList";
import MobileInternalMemo from "./MobileInternalMemo";
import MobileDocumentReader from "./MobileDocumentReader";
import LetterChatModal from "../components/LetterChatModal";
import GpsTracker from "../components/GpsTracker";
import { canUserApproveLetter } from "../components/ApproverInbox";
import { isLetterVisibleToUser } from "../services/storage";

export default function MobileLayout({
  currentUser,
  letters = [],
  branches = [],
  externalPreviewLetter = null,
  onCloseExternalPreview,
  onLogout,
  onSwitchToDesktop,
  onSwitchUser,
  onApproveLetter,
  onRejectLetter,
  onRequestRevision,
  onUpdateNotes,
  onOpenInstall,
  onDuplicateLetter,
}) {
  const [activeTab, setActiveTab] = useState("dashboard"); // 'dashboard' | 'archive' | 'inbox' | 'memo' | 'products' | 'profile'
  const [archiveFilter, setArchiveFilter] = useState("all");
  const [chattingLetter, setChattingLetter] = useState(null);
  const [previewingLetter, setPreviewingLetter] = useState(null);

  useEffect(() => {
    if (externalPreviewLetter) {
      setPreviewingLetter(externalPreviewLetter);
    }
  }, [externalPreviewLetter]);

  const handleNavigateTab = (tab, filter = null) => {
    if (tab === "archive") {
      setArchiveFilter(filter || "all");
    }
    setActiveTab(tab);
  };

  // Filter surat persis seperti di Desktop (Hanya surat yang berhak dilihat user)
  const visibleLetters = letters.filter((l) =>
    isLetterVisibleToUser(l, currentUser),
  );

  // Hitung berapa surat yang butuh approval user saat ini
  const pendingApprovalsCount = visibleLetters.filter((l) =>
    canUserApproveLetter(l, currentUser),
  ).length;

  const activePreviewLetter = previewingLetter
    ? visibleLetters.find((l) => l.id === previewingLetter.id) ||
      letters.find((l) => l.id === previewingLetter.id) ||
      previewingLetter
    : null;

  return (
    <div className="min-h-screen bg-slate-900/80 sm:py-4 flex justify-center text-slate-800 antialiased selection:bg-blue-500 selection:text-white">
      {/* Mobile Container (max-w-md like native smartphone) */}
      <div className="w-full max-w-md min-h-screen sm:min-h-[844px] bg-[#F6F8FC] flex flex-col shadow-2xl relative sm:rounded-[36px] overflow-hidden border border-slate-700/30">
        {/* Top Header */}
        <MobileHeader
          currentUser={currentUser}
          activeTab={activeTab}
          onNavigateTab={handleNavigateTab}
          onLogout={onLogout}
          onSwitchToDesktop={onSwitchToDesktop}
          pendingApprovalsCount={pendingApprovalsCount}
          onOpenInbox={() => handleNavigateTab("inbox")}
          onOpenInstall={onOpenInstall}
        />

        {/* Main Content Area (Seamless overlapping curved sheet) */}
        <main className="relative z-10 flex-1 -mt-5 bg-[#F6F8FC] rounded-t-[20px] px-4 pt-4 pb-24">
          {activeTab === "dashboard" && (
            <MobileDashboard
              currentUser={currentUser}
              letters={visibleLetters}
              pendingApprovalsCount={pendingApprovalsCount}
              onNavigateTab={handleNavigateTab}
              onPreviewLetter={(l) => setPreviewingLetter(l)}
              onOpenChat={(l) => setChattingLetter(l)}
              onSwitchToDesktop={onSwitchToDesktop}
            />
          )}

          {activeTab === "archive" && (
            <MobileLetterList
              currentUser={currentUser}
              letters={visibleLetters}
              branches={branches}
              initialStatusFilter={archiveFilter}
              onPreviewLetter={(l) => setPreviewingLetter(l)}
              onOpenChat={(l) => setChattingLetter(l)}
              onApproveLetter={onApproveLetter}
              onRejectLetter={onRejectLetter}
              onRequestRevision={onRequestRevision}
              onDuplicateLetter={onDuplicateLetter}
            />
          )}

          {activeTab === "inbox" && (
            <MobileApproverInbox
              currentUser={currentUser}
              letters={visibleLetters}
              branches={branches}
              onPreviewLetter={(l) => setPreviewingLetter(l)}
              onOpenChat={(l) => setChattingLetter(l)}
              onApproveLetter={onApproveLetter}
              onRejectLetter={onRejectLetter}
              onRequestRevision={onRequestRevision}
              onUpdateNotes={onUpdateNotes}
            />
          )}

          {activeTab === "memo" && (
            <MobileInternalMemo currentUser={currentUser} />
          )}

          {activeTab === "products" && (
            <MobileProductList currentUser={currentUser} />
          )}

          {activeTab === "gps" && (
            <GpsTracker onBack={() => setActiveTab("dashboard")} />
          )}

          {activeTab === "profile" && (
            <MobileProfile
              currentUser={currentUser}
              onLogout={onLogout}
              onSwitchToDesktop={onSwitchToDesktop}
              onSwitchUser={onSwitchUser}
              onOpenInstall={onOpenInstall}
            />
          )}
        </main>

        {/* Bottom Floating Navigation Bar (4 Tab: Beranda, Inbox, IM, Profile) */}
        <MobileBottomNav
          activeTab={activeTab}
          onTabChange={(tab) => setActiveTab(tab)}
          pendingApprovalsCount={pendingApprovalsCount}
        />

        {/* Mobile Document Reader (Card Sheet Mobile-First) */}
        {activePreviewLetter && (
          <MobileDocumentReader
            letter={activePreviewLetter}
            currentUser={currentUser}
            branches={branches}
            onClose={() => {
              setPreviewingLetter(null);
              if (onCloseExternalPreview) onCloseExternalPreview();
            }}
            onOpenChat={(l) => setChattingLetter(l)}
            onDuplicate={onDuplicateLetter}
            onApprove={(id, note) => {
              if (onApproveLetter) onApproveLetter(id, note);
            }}
            onReject={(id, reason) => {
              if (onRejectLetter) onRejectLetter(id, reason);
            }}
            onRequestRevision={(id, note) => {
              if (onRequestRevision) onRequestRevision(id, note);
            }}
            onUpdateNotes={(targetIdx, newNote) => {
              if (onUpdateNotes)
                onUpdateNotes(activePreviewLetter.id, targetIdx, newNote);
            }}
          />
        )}

        {/* Chat Modal (ditempatkan di paling akhir agar selalu tampil di atas reader/sheet) */}
        {chattingLetter && (
          <LetterChatModal
            letterId={chattingLetter.id}
            initialLetter={chattingLetter}
            letter={chattingLetter}
            currentUser={currentUser}
            onClose={() => setChattingLetter(null)}
          />
        )}
      </div>
    </div>
  );
}
