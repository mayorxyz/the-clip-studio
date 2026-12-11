let clips = [];
let selected = new Set();
let lastDataHash = "";

async function fetchClips() {
    const params = new URLSearchParams();

    const series = document.getElementById("filter-series").value;
    const bucket = document.getElementById("filter-bucket").value;
    const status = document.getElementById("filter-status").value;

    if (series) params.append("series", series);
    if (bucket) params.append("bucket", bucket);
    if (status) params.append("status", status);

    const res = await fetch("/api/clips?" + params.toString());
    const data = await res.json();

    const hash = JSON.stringify(data);
    if (hash !== lastDataHash) {
        lastDataHash = hash;
        clips = data;
        render();
    }
}

function render() {
    const grid = document.getElementById("grid");
    const search = document.getElementById("search").value.toLowerCase();

    grid.innerHTML = "";

    clips.forEach(clip => {
        if (
            search &&
            !clip.caption?.toLowerCase().includes(search) &&
            !clip.description?.toLowerCase().includes(search)
        ) return;

        const card = document.createElement("div");
        card.className = "card";

        const isSelected = selected.has(clip.id);

        card.innerHTML = `
            <input type="checkbox" ${isSelected ? "checked" : ""} 
                onchange="toggleSelect('${clip.id}', this.checked)">

            <video src="/video/${clip.output_file}" controls></video>

            <div><b>${clip.series || ""}</b></div>
            <div>${clip.bucket || ""}</div>

            <div>${clip.caption || ""}</div>
            <div>${clip.description || ""}</div>

            <div class="badge ${clip.status}">
                ${clip.status}
            </div>

            <div>
                <button onclick="updateStatus('${clip.id}', 'approved')">Accept</button>
                <button onclick="updateStatus('${clip.id}', 'pending')">Reject</button>
                ${clip.status === 'failed' ? `<button onclick="retry('${clip.id}')">Retry</button>` : ""}
            </div>
        `;

        grid.appendChild(card);
    });

    document.getElementById("selected-count").innerText =
        "Selected: " + selected.size;
}

function toggleSelect(id, checked) {
    if (checked) selected.add(id);
    else selected.delete(id);
    render();
}

async function updateStatus(id, status) {
    await fetch(`/api/clips/${id}/status`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({status})
    });
    fetchClips();
}

async function retry(id) {
    await fetch(`/api/clips/${id}/retry`, { method: "POST" });
    fetchClips();
}

document.getElementById("filter-series").onchange = fetchClips;
document.getElementById("filter-bucket").onchange = fetchClips;
document.getElementById("filter-status").onchange = fetchClips;

document.getElementById("search").oninput = render;

document.getElementById("import-btn").onclick = async () => {
    const res = await fetch("/api/import", { method: "POST" });
    const data = await res.json();
    alert("Imported: " + (data.count || 0));
    fetchClips();
};

setInterval(fetchClips, 10000);

fetchClips();