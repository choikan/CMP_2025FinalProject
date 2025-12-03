let closetItems = [];
let historyItems = [];
let editingItemId = null;

document.addEventListener("DOMContentLoaded", () => {
    loadCloset();

    if (document.getElementById("history-section") || document.getElementById("recommend-section")) {
        loadHistory();
    }
});

/* ---------- 공통 유틸 ---------- */

function escapeHtml(str) {
    if (!str) return "";
    return str.replace(/[&<>"']/g, (c) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    }[c]));
}

function attachNameClickHandlers(rootEl) {
    if (!rootEl) return;
    const buttons = rootEl.querySelectorAll(".recommend-name-btn");
    buttons.forEach((btn) => {
        btn.addEventListener("click", () => {
            const name = btn.getAttribute("data-item-name") || "";
            showItemDetailFromName(name);
        });
    });
}

/* ---------- Closet 관련 ---------- */

async function loadCloset() {
    try {
        const res = await fetch("/api/closet");
        const data = await res.json();
        closetItems = data.items || [];
        renderCloset();
    } catch (e) {
        console.error(e);
    }
}

function renderCloset() {
    const container = document.getElementById("closet-list-container");
    if (!container) return; 
    container.innerHTML = "";

    const categories = ["상의", "하의", "겉옷", "신발", "기타"];

    categories.forEach((cat) => {
        const section = document.createElement("div");
        section.className = "closet-category";

        const title = document.createElement("h4");
        title.textContent = cat;
        section.appendChild(title);

        const items = closetItems.filter((i) => i.category === cat);
        if (items.length === 0) {
            const empty = document.createElement("p");
            empty.className = "muted small";
            empty.textContent = "등록된 옷이 없습니다.";
            section.appendChild(empty);
                } else {
            const ul = document.createElement("ul");
            ul.className = "closet-item-list";

            items.forEach((item) => {
                const li = document.createElement("li");
                li.className = "closet-item-row";

                const left = document.createElement("div");
                left.className = "closet-item-main";

                const nameBtn = document.createElement("button");
                nameBtn.className = "link-btn closet-item-name";
                nameBtn.textContent = item.name || "(이름 없음)";
                nameBtn.onclick = () => showSelectedItem(item.id);
                left.appendChild(nameBtn);

                const right = document.createElement("div");
                right.className = "closet-item-actions";

                const editBtn = document.createElement("button");
                editBtn.className = "tiny-btn";
                editBtn.textContent = "수정";
                editBtn.onclick = () => startEditItem(item.id);

                const delBtn = document.createElement("button");
                delBtn.className = "tiny-btn danger";
                delBtn.textContent = "삭제";
                delBtn.onclick = () => deleteItem(item.id);

                right.appendChild(editBtn);
                right.appendChild(delBtn);

                li.appendChild(left);
                li.appendChild(right);
                ul.appendChild(li);
            });

            section.appendChild(ul);
        }


        container.appendChild(section);
    });
}

function collectSeasonsFromForm() {
    const nodes = document.querySelectorAll("input[name='season']:checked");
    return Array.from(nodes).map((n) => n.value);
}

function setSeasonsToForm(seasons) {
    const nodes = document.querySelectorAll("input[name='season']");
    nodes.forEach((n) => {
        n.checked = seasons && seasons.includes(n.value);
    });
}

function resetClosetForm() {
    const cat = document.getElementById("category-select");
    if (!cat) return;

    document.getElementById("category-select").value = "상의";
    document.getElementById("name-input").value = "";
    document.getElementById("type-input").value = "";
    document.getElementById("features-input").value = "";
    document.getElementById("style-input").value = "";
    document.getElementById("etc-input").value = "";
    setSeasonsToForm([]);
    editingItemId = null;
    const btn = document.getElementById("closet-submit-btn");
    if (btn) btn.textContent = "옷장에 추가";
}

async function submitClosetForm() {
    const categoryEl = document.getElementById("category-select");
    if (!categoryEl) return;

    const category = categoryEl.value.trim();
    const name = document.getElementById("name-input").value.trim();
    const item_type = document.getElementById("type-input").value.trim();
    const features = document.getElementById("features-input").value.trim();
    const seasons = collectSeasonsFromForm();
    const style = document.getElementById("style-input").value.trim();
    const etc = document.getElementById("etc-input").value.trim();

    const payload = { category, name, item_type, features, seasons, style, etc };
    try {
        if (editingItemId) {
            await fetch(`/api/closet/${editingItemId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
        } else {
            await fetch("/api/closet", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
        }
        await loadCloset();
        resetClosetForm();
    } catch (e) {
        console.error(e);
    }
}

function startEditItem(id) {
    const item = closetItems.find((i) => i.id === id);
    if (!item) return;
    editingItemId = id;

    const btn = document.getElementById("closet-submit-btn");
    if (btn) btn.textContent = "수정 완료";

    document.getElementById("category-select").value = item.category || "상의";
    document.getElementById("name-input").value = item.name || "";
    document.getElementById("type-input").value = item.item_type || "";
    document.getElementById("features-input").value = item.features || "";
    document.getElementById("style-input").value = item.style || "";
    document.getElementById("etc-input").value = item.etc || "";
    setSeasonsToForm(item.seasons || []);

    showSelectedItem(id);
}

async function deleteItem(id) {
    if (!confirm("이 옷을 삭제할까요?")) return;
    try {
        await fetch(`/api/closet/${id}`, { method: "DELETE" });
        await loadCloset();
        const selected = document.querySelector("#selected-item-detail");
        if (selected) {
            selected.innerHTML = `
                <div><dt>구분</dt><dd>-</dd></div>
                <div><dt>이름</dt><dd>-</dd></div>
                <div><dt>종류</dt><dd>-</dd></div>
                <div><dt>특징</dt><dd>-</dd></div>
                <div><dt>계절감</dt><dd>-</dd></div>
                <div><dt>스타일</dt><dd>-</dd></div>
                <div><dt>기타</dt><dd>-</dd></div>
            `;
        }
    } catch (e) {
        console.error(e);
    }
}

function showSelectedItem(id) {
    const item = closetItems.find((i) => i.id === id);
    if (!item) return;
    const dl = document.getElementById("selected-item-detail");
    if (!dl) return;
    dl.innerHTML = `
        <div><dt>구분</dt><dd>${item.category || "-"}</dd></div>
        <div><dt>이름</dt><dd>${item.name || "-"}</dd></div>
        <div><dt>종류</dt><dd>${item.item_type || "-"}</dd></div>
        <div><dt>특징</dt><dd>${item.features || "-"}</dd></div>
        <div><dt>계절감</dt><dd>${(item.seasons || []).join(", ") || "-"}</dd></div>
        <div><dt>스타일</dt><dd>${item.style || "-"}</dd></div>
        <div><dt>기타</dt><dd>${item.etc || "-"}</dd></div>
    `;
}

/* ---------- 이름 클릭 시 상세 정보 (코디 페이지에서 사용) ---------- */

function showItemDetailFromName(name) {
    if (!name) return;

    const dl =
        document.getElementById("global-item-detail-dl") ||
        document.getElementById("recommend-item-detail-dl") ||
        document.getElementById("selected-item-detail");

    if (!dl) return;

    const item = closetItems.find((i) => i.name === name);
    if (!item) {
        dl.innerHTML = `
            <div><dt>이름</dt><dd>${escapeHtml(name)}</dd></div>
            <div><dt>비고</dt><dd>옷장에서 항목을 찾을 수 없습니다.</dd></div>
        `;
        return;
    }

    dl.innerHTML = `
        <div><dt>구분</dt><dd>${escapeHtml(item.category || "-")}</dd></div>
        <div><dt>이름</dt><dd>${escapeHtml(item.name || "-")}</dd></div>
        <div><dt>종류</dt><dd>${escapeHtml(item.item_type || "-")}</dd></div>
        <div><dt>특징</dt><dd>${escapeHtml(item.features || "-")}</dd></div>
        <div><dt>계절감</dt><dd>${escapeHtml((item.seasons || []).join(", ") || "-")}</dd></div>
        <div><dt>스타일</dt><dd>${escapeHtml(item.style || "-")}</dd></div>
        <div><dt>기타</dt><dd>${escapeHtml(item.etc || "-")}</dd></div>
    `;
}

/* ---------- AI 코디 추천 ---------- */

async function requestRecommendation() {
    if (!document.getElementById("recommend-section")) return;

    const city = document.getElementById("city-input").value.trim();
    const note = document.getElementById("note-input").value.trim();

    const resultBox = document.getElementById("recommend-result");
    resultBox.classList.add("loading");
    document.getElementById("recommend-summary").textContent = "AI가 코디를 생각하는 중입니다...";
    document.getElementById("recommend-detail").innerHTML = "";
    document.getElementById("image-gallery").innerHTML = "";

    try {
        const res = await fetch("/api/recommend", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ city, note }),
        });
        const data = await res.json();
        if (data.error) {
            document.getElementById("recommend-summary").textContent = data.error;
            return;
        }
        const advice = data.advice;
        renderRecommendation(advice);
        await loadHistory();
    } catch (e) {
        console.error(e);
        document.getElementById("recommend-summary").textContent = "추천 중 오류가 발생했습니다.";
    } finally {
        resultBox.classList.remove("loading");
    }
}

// outfit 정보를 HTML로 만드는 공통 함수
function buildOutfitHTML(advice) {
    const categories = ["상의", "하의", "겉옷", "신발", "기타"];

    if (advice.items && advice.items.length) {
        const byCat = {};
        advice.items.forEach((it) => {
            const cat = it.category || "";
            const name = it.name || "";
            if (!cat || !name) return;
            if (!byCat[cat]) byCat[cat] = [];
            byCat[cat].push(name);
        });

        let html = '<ul class="recommend-list">';
        categories.forEach((cat) => {
            const names = byCat[cat];
            if (!names || !names.length) return;
            const buttons = names
                .map(
                    (n) =>
                        `<button type="button" class="link-btn link-btn-small recommend-name-btn" data-item-name="${escapeHtml(
                            n
                        )}">${escapeHtml(n)}</button>`
                )
                .join(", ");
            html += `<li><strong>${cat}</strong> ${buttons}</li>`;
        });
        html += "</ul>";
        return html;
    }

    const mapping = {
        "상의": advice.tops,
        "하의": advice.bottoms,
        "겉옷": advice.outerwear,
        "신발": advice.shoes,
        "기타": advice.accessories,
    };

    let html = '<ul class="recommend-list">';
    categories.forEach((cat) => {
        const text = mapping[cat];
        if (!text) return;
        html += `<li><strong>${cat}</strong> ${escapeHtml(text)}</li>`;
    });
    html += "</ul>";
    return html;
}

function renderRecommendation(advice) {
    if (!advice) return;
    const summaryEl = document.getElementById("recommend-summary");
    const detailEl = document.getElementById("recommend-detail");
    const galleryEl = document.getElementById("image-gallery");
    if (!summaryEl || !detailEl || !galleryEl) return;

    summaryEl.textContent = advice.summary || "";

    const outfitHTML = buildOutfitHTML(advice);
    const extraTipsHTML =
        advice.extra_tips && advice.extra_tips.length
            ? `<div class="extra-tips">
                    <h4>추가 팁</h4>
                    <ul>${advice.extra_tips.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
               </div>`
            : "";

    detailEl.innerHTML = outfitHTML + extraTipsHTML;
    attachNameClickHandlers(detailEl);

    galleryEl.innerHTML = "";
    const images = advice.image_urls || [];
    images.forEach((url) => {
        const img = document.createElement("img");
        img.src = url;
        img.alt = "추천 코디 예시 이미지";
        galleryEl.appendChild(img);
    });
}

/* ---------- 추천 기록 ---------- */

async function loadHistory() {
    if (!document.getElementById("history-section") && !document.getElementById("recommend-section")) {
        return;
    }
    try {
        const res = await fetch("/api/history");
        const data = await res.json();
        historyItems = data.history || [];
        renderHistory();
    } catch (e) {
        console.error(e);
    }
}

function renderHistory() {
    const listEl = document.getElementById("history-list");
    if (!listEl) return;
    listEl.innerHTML = "";
    if (!historyItems.length) {
        const li = document.createElement("li");
        li.className = "muted";
        li.textContent = "아직 저장된 추천 기록이 없습니다.";
        listEl.appendChild(li);
        return;
    }

    historyItems.forEach((rec, idx) => {
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.className = "history-item-btn";
        btn.innerHTML = `
            <span class="history-main">${escapeHtml(rec.datetime || "")} · ${escapeHtml(
            rec.city || "도시 없음"
        )}</span>
            <span class="history-sub">${escapeHtml(rec.weather_summary || "")}</span>
            <span class="history-sub">${escapeHtml(rec.advice_summary || "")}</span>
        `;
        btn.onclick = () => showHistoryRecord(idx);
        li.appendChild(btn);
        listEl.appendChild(li);
    });
}

function showHistoryRecord(index) {
    const rec = historyItems[index];
    if (!rec) return;
    const preview = document.getElementById("history-preview-content");
    if (!preview) return;
    const advice = rec.advice || {};
    const outfitHTML = buildOutfitHTML(advice);

    preview.innerHTML = `
        <p class="muted small">${escapeHtml(rec.datetime || "")} · ${escapeHtml(
        rec.city || ""
    )} · ${escapeHtml(rec.weather_summary || "")}</p>
        <h4 class="history-summary">${escapeHtml(advice.summary || rec.advice_summary || "")}</h4>
        ${outfitHTML}
        ${
            advice.extra_tips && advice.extra_tips.length
                ? `<div class="extra-tips">
                        <h4>추가 팁</h4>
                        <ul>${advice.extra_tips.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
                   </div>`
                : ""
        }
    `;
    attachNameClickHandlers(preview);
}

/* ---------- AI 쇼핑 도우미 ---------- */

async function askShoppingAssistant() {
    if (!document.getElementById("shopping-section")) return;

    const question = document.getElementById("shopping-input").value.trim();
    if (!question) {
        alert("쇼핑 고민을 입력해 주세요.");
        return;
    }

    const box = document.getElementById("shopping-result");
    box.classList.add("loading");
    box.innerHTML = `
        <h3>쇼핑 추천 결과</h3>
        <p class="muted">AI가 어떤 아이템이 좋을지 고민 중입니다...</p>
    `;

    try {
        const res = await fetch("/api/shopping", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question }),
        });
        const data = await res.json();
        if (data.error) {
            box.innerHTML = `
                <h3>쇼핑 추천 결과</h3>
                <p class="muted">${escapeHtml(data.error)}</p>
            `;
            return;
        }

        box.innerHTML = `
            <h3>추천 아이템</h3>
            <p class="highlight">${escapeHtml(data.recommended_item || "")}</p>
            <div class="shopping-section">
                <h4>이유</h4>
                <ul>${(data.reasoning || []).map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>
            </div>
            <div class="shopping-section">
                <h4>옷장과의 궁합</h4>
                <p>${escapeHtml(data.match_with_closet || "")}</p>
            </div>
            <div class="shopping-section">
                <h4>가격/가성비</h4>
                <p>${escapeHtml(data.price_efficiency || "")}</p>
            </div>
            <div class="shopping-section">
                <h4>주의할 점</h4>
                <p>${escapeHtml(data.caution || "")}</p>
            </div>
        `;
    } catch (e) {
        console.error(e);
        box.innerHTML = `
            <h3>쇼핑 추천 결과</h3>
            <p class="muted">AI 쇼핑 도우미 사용 중 오류가 발생했습니다.</p>
        `;
    } finally {
        box.classList.remove("loading");
    }
}
