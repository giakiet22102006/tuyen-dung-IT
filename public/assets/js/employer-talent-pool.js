/**
 * Employer Talent Pool — Invite Candidate & Safe Candidate Profile Preview modals.
 */
(function () {
  "use strict";

  function showModal(el) {
    if (!el) return;
    el.classList.remove("hidden");
    el.classList.add("flex");
  }

  function hideModal(el) {
    if (!el) return;
    el.classList.add("hidden");
    el.classList.remove("flex");
  }

  function createEl(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function createSection(title, items, renderItem) {
    if (!items || !items.length) return null;
    const wrap = createEl("div");
    wrap.appendChild(createEl("h4", "text-[12px] font-[800] uppercase tracking-wider text-[#000065] mb-[8px]", title));
    const list = createEl("div", "space-y-[10px]");
    items.forEach((item) => list.appendChild(renderItem(item)));
    wrap.appendChild(list);
    return wrap;
  }

  function createCard(lines) {
    const box = createEl("div", "p-[12px] rounded-[10px] border border-gray-200 bg-gray-50/60");
    lines.forEach((ln) => {
      if (ln) box.appendChild(ln);
    });
    return box;
  }

  function buildContactBlock(candidate) {
    const contact = createEl("div", "grid grid-cols-1 sm:grid-cols-2 gap-[8px]");
    contact.appendChild(createEl("div", "", `Email: ${candidate.email || "—"}`));
    contact.appendChild(createEl("div", "", `Điện thoại: ${candidate.phone || "—"}`));
    if (candidate.expectedSalary) {
      contact.appendChild(
        createEl("div", "", `Lương kỳ vọng: ${Number(candidate.expectedSalary).toLocaleString("vi-VN")} USD/tháng`)
      );
    }
    const links = [
      ["GitHub", candidate.githubUrl],
      ["LinkedIn", candidate.linkedinUrl],
      ["Portfolio", candidate.portfolioUrl],
    ];
    links.forEach(([label, url]) => {
      if (!url) return;
      const row = createEl("div");
      row.appendChild(document.createTextNode(`${label}: `));
      const a = createEl("a", "text-[#0088FF] underline break-all", url);
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer nofollow";
      row.appendChild(a);
      contact.appendChild(row);
    });
    return contact;
  }

  function buildDetailSections(candidate) {
    return [
      createSection("Kinh nghiệm làm việc", candidate.workExperience, (w) =>
        createCard([
          createEl("div", "font-[700] text-gray-900", [w.position, w.company].filter(Boolean).join(" @ ")),
          createEl("div", "text-[12px] text-gray-500", [w.startDate, w.isCurrent ? "Hiện tại" : w.endDate].filter(Boolean).join(" → ")),
          w.description ? createEl("div", "mt-[4px] whitespace-pre-line", w.description) : null,
        ])
      ),
      createSection("Dự án nổi bật", candidate.projects, (p) => {
        let linkNode = null;
        if (p.link) {
          linkNode = createEl("a", "text-[#0088FF] underline text-[12px] break-all", p.link);
          linkNode.href = p.link;
          linkNode.target = "_blank";
          linkNode.rel = "noopener noreferrer nofollow";
        }
        return createCard([
          createEl("div", "font-[700] text-gray-900", [p.name, p.role].filter(Boolean).join(" — ")),
          p.techStack ? createEl("div", "text-[12px] text-gray-500", `Tech stack: ${p.techStack}`) : null,
          p.description ? createEl("div", "mt-[4px] whitespace-pre-line", p.description) : null,
          linkNode,
        ]);
      }),
      createSection("Học vấn", candidate.education, (e) =>
        createCard([
          createEl("div", "font-[700] text-gray-900", [e.school, e.major].filter(Boolean).join(" — ")),
          e.gradYear ? createEl("div", "text-[12px] text-gray-500", `Tốt nghiệp: ${e.gradYear}`) : null,
        ])
      ),
      createSection("Chứng chỉ", candidate.certificates, (ct) =>
        createCard([
          createEl("div", "font-[700] text-gray-900", ct.name),
          createEl("div", "text-[12px] text-gray-500", [ct.organization, ct.year].filter(Boolean).join(" • ")),
        ])
      ),
    ];
  }

  function renderCandidateProfileModal(els, c) {
    els.profileName.textContent = c.fullName || "Ứng viên";
    els.profileTitle.textContent = [c.title, c.level ? c.level.toUpperCase() : "", `${c.yearsOfExperience || 0} năm kinh nghiệm`]
      .filter(Boolean)
      .join(" • ");
    els.profilePdf.href = c.pdfUrl;
    els.profileBody.textContent = "";

    els.profileBody.appendChild(buildContactBlock(c));
    if (c.bio) {
      els.profileBody.appendChild(createEl("p", "italic bg-gray-50 p-[10px] rounded-[8px] whitespace-pre-line", c.bio));
    }
    if (c.skills && c.skills.length) {
      const skills = createEl("div", "flex flex-wrap gap-[6px]");
      c.skills.forEach((s) =>
        skills.appendChild(
          createEl("span", "bg-blue-50 text-[#0066CC] border border-blue-100 text-[12px] font-[600] px-[8px] py-[2px] rounded-[6px]", s)
        )
      );
      els.profileBody.appendChild(skills);
    }
    buildDetailSections(c).forEach((node) => {
      if (node) els.profileBody.appendChild(node);
    });
  }

  function initTalentPool() {
    const inviteModal = document.getElementById("inviteCandidateModal");
    const profileModal = document.getElementById("candidateProfileModal");
    const profileEls = {
      profileBody: document.getElementById("profileModalBody"),
      profileName: document.getElementById("profileModalName"),
      profileTitle: document.getElementById("profileModalTitle"),
      profilePdf: document.getElementById("profileModalPdf"),
    };

    function openInviteModal(candidateId, candidateName) {
      const form = document.getElementById("inviteCandidateForm");
      const nameEl = document.getElementById("modalCandidateName");
      if (!inviteModal || !form) return;
      form.action = `/employer/candidates/${encodeURIComponent(candidateId)}/invite`;
      if (nameEl) nameEl.textContent = `Ứng viên: ${candidateName}`;
      showModal(inviteModal);
    }

    async function openProfile(candidateId) {
      profileEls.profileName.textContent = "Hồ sơ ứng viên";
      profileEls.profileTitle.textContent = "";
      profileEls.profileBody.textContent = "Đang tải hồ sơ...";
      profileEls.profilePdf.href = `/employer/candidates/${encodeURIComponent(candidateId)}/pdf`;
      showModal(profileModal);
      try {
        const res = await fetch(`/employer/candidates/${encodeURIComponent(candidateId)}`, {
          headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          profileEls.profileBody.textContent = data.message || "Không tải được hồ sơ ứng viên.";
          return;
        }
        renderCandidateProfileModal(profileEls, data.candidate);
      } catch {
        profileEls.profileBody.textContent = "Lỗi kết nối máy chủ, vui lòng thử lại.";
      }
    }

    document.querySelectorAll(".btn-open-invite-modal").forEach((btn) => {
      btn.addEventListener("click", () => openInviteModal(btn.dataset.candidateId || "", btn.dataset.candidateName || ""));
    });
    document.querySelectorAll("[data-close-invite]").forEach((btn) => {
      btn.addEventListener("click", () => hideModal(inviteModal));
    });
    document.querySelectorAll(".btn-view-profile").forEach((btn) => {
      btn.addEventListener("click", () => openProfile(btn.dataset.candidateId || ""));
    });
    const btnCloseProfile = document.getElementById("btnCloseProfileModal");
    if (btnCloseProfile) {
      btnCloseProfile.addEventListener("click", () => hideModal(profileModal));
    }

    [inviteModal, profileModal].forEach((m) => {
      if (!m) return;
      m.addEventListener("click", (e) => {
        if (e.target === m) hideModal(m);
      });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        hideModal(inviteModal);
        hideModal(profileModal);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTalentPool);
  } else {
    initTalentPool();
  }
})();
