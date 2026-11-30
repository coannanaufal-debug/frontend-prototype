/**
 * Jurnal Rak Aggregation API mock (local, deterministic).
 *
 * Routes (see postman/collection.yaml for the full contract):
 *   GET /api/papers?q=&category=&source=&openAccess=&page=&limit=
 *   GET /api/papers/:id
 *   GET /api/sources
 *   GET /api/categories
 *
 * Scenarios via the x-mock-scenario request header:
 *   default        all upstreams healthy (200)
 *   upstream-down  Scopus + Google Scholar down: warnings + partial results (200)
 *   all-down       every upstream down (502)
 *
 * Data is copied from src/data/mockPapers.ts so this handler stays a single
 * CommonJS file (no TS imports, safe for `postman mock run`).
 */
const http = require('http')

const PORT = process.env.PORT || 4500
const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' }

const SOURCES = [
  'Scopus',
  'Sinta',
  'DOAJ',
  'Google Scholar',
  'Crossref',
  'Europe PMC',
  'arXiv',
]
const FAILED_UPSTREAMS = ['Scopus', 'Google Scholar']

const PAPERS = [
  {
    id: 'p1',
    title: 'Deep Learning-Based Intrusion Detection System for IoT Networks: A Survey',
    authors: ['Ahmad Fauzi', 'Rini Setiawati', 'Budi Santoso'],
    year: 2026,
    journal: 'IEEE Access',
    doi: '10.1109/ACCESS.2026.1234567',
    category: 'teknik-ti',
    sources: ['Scopus', 'DOAJ'],
    openAccess: true,
    abstract:
      'This paper surveys recent advances in deep learning methods applied to intrusion detection in Internet of Things (IoT) environments. We analyze 120 papers published between 2022 and 2026, categorizing methods by architecture type, dataset, and performance metrics. Results indicate that transformer-based models outperform CNN-LSTM hybrids in detecting zero-day attacks with an average F1-score of 0.94.',
    citations: 142,
    publisher: 'IEEE',
  },
  {
    id: 'p2',
    title: 'Pengaruh Digital Marketing terhadap Keputusan Pembelian Generasi Z di Indonesia',
    authors: ['Dewi Rahayu', 'Muhammad Iqbal', 'Siti Fatimah'],
    year: 2025,
    journal: 'Jurnal Manajemen Indonesia',
    doi: '10.25041/jmi.2025.4321',
    category: 'manajemen',
    sources: ['Sinta', 'DOAJ'],
    openAccess: true,
    abstract:
      'Penelitian ini menganalisis pengaruh digital marketing (media sosial, influencer marketing, dan e-WOM) terhadap keputusan pembelian konsumen Generasi Z di Indonesia menggunakan Structural Equation Modeling (SEM). Sampel berjumlah 342 responden dari 5 kota besar di Indonesia. Hasil menunjukkan bahwa influencer marketing memiliki pengaruh signifikan (β=0.42, p<0.001) terhadap keputusan pembelian.',
    citations: 87,
    publisher: 'Universitas Trisakti',
  },
  {
    id: 'p3',
    title: 'Climate Diplomacy in Southeast Asia: ASEAN Framework Effectiveness Post-2023',
    authors: ['Dr. Layla Hassan', 'James Whitfield'],
    year: 2026,
    journal: 'Asian Journal of International Relations',
    doi: '10.1080/ajir.2026.98765',
    category: 'sosial-hi',
    sources: ['Scopus', 'Google Scholar'],
    openAccess: false,
    abstract:
      'This study evaluates the effectiveness of ASEAN climate diplomacy frameworks following the 2023 Kuala Lumpur Declaration. Using qualitative content analysis of 48 official documents and 20 expert interviews, we find that while multilateral commitments have increased, binding enforcement mechanisms remain insufficient.',
    citations: 34,
    publisher: 'Routledge',
  },
  {
    id: 'p4',
    title: 'Efektivitas Telemedicine terhadap Kepatuhan Minum Obat Pasien Hipertensi',
    authors: ['dr. Nurul Hidayah', 'Prof. Bambang Gunawan', 'Ayu Lestari'],
    year: 2025,
    journal: 'Jurnal Kesehatan Masyarakat Indonesia',
    doi: '10.21109/jkmi.2025.5678',
    category: 'kesehatan',
    sources: ['DOAJ'],
    openAccess: true,
    abstract:
      'Penelitian kuasi-eksperimental ini membandingkan kepatuhan minum obat antihipertensi pada pasien yang menggunakan layanan telemedicine versus konsultasi tatap muka selama 6 bulan. Total 180 subjek dibagi menjadi dua kelompok. Kelompok telemedicine menunjukkan kepatuhan lebih tinggi (78.3%) dibandingkan kelompok kontrol (61.2%), dengan perbedaan bermakna (p=0.004).',
    citations: 56,
    publisher: 'Ikatan Dokter Indonesia',
  },
  {
    id: 'p5',
    title: 'Federated Learning for Privacy-Preserving Healthcare Data Analysis',
    authors: ['Li Wei', 'Priya Sharma', 'Marco Bianchi'],
    year: 2026,
    journal: 'Nature Digital Medicine',
    doi: '10.1038/s41746-026-00123-4',
    category: 'kesehatan',
    sources: ['Scopus', 'DOAJ'],
    openAccess: true,
    abstract:
      'We propose FL-MedNet, a federated learning framework enabling collaborative model training across hospitals without sharing raw patient data. Evaluated on 15 hospitals across 5 countries with 1.2M records, FL-MedNet achieves 97.1% diagnostic accuracy on chest X-ray classification while satisfying GDPR and HIPAA requirements.',
    citations: 211,
    publisher: 'Nature Publishing Group',
  },
  {
    id: 'p6',
    title: 'Analisis Faktor Penyebab Turnover Intention Karyawan Milenial di Sektor Perbankan',
    authors: ['Irwan Kusuma', 'Nadia Permata'],
    year: 2025,
    journal: 'Jurnal Ekonomi & Bisnis',
    doi: '10.19105/jeb.2025.1122',
    category: 'manajemen',
    sources: ['Sinta', 'DOAJ'],
    openAccess: true,
    abstract:
      'Penelitian ini menginvestigasi determinan niat keluar (turnover intention) karyawan milenial di 10 bank umum Indonesia. Menggunakan model regresi logistik berganda pada 265 responden, ditemukan bahwa work-life balance (OR=3.12) dan pengembangan karier (OR=2.78) merupakan prediktor terkuat, melebihi kompensasi finansial.',
    citations: 43,
    publisher: 'IAIN Madura',
  },
  {
    id: 'p7',
    title: 'RAG-KI: Retrieval-Augmented Generation untuk Tanya Jawab Basis Pengetahuan Bahasa Indonesia',
    authors: ['Raka Pratama', 'Salsabila Putri', 'Dimas Aditya'],
    year: 2026,
    journal: 'Jurnal Teknologi Informasi dan Ilmu Komputer',
    doi: '10.25126/jtiik.2026311842',
    category: 'teknik-ti',
    sources: ['Crossref', 'arXiv', 'DOAJ'],
    openAccess: true,
    abstract:
      'Penelitian ini mengusulkan RAG-KI, arsitektur retrieval-augmented generation untuk sistem tanya jawab berbahasa Indonesia pada basis pengetahuan institusi. Pendekatan ini menggabungkan embedding dokumen, pencarian vektor, dan pembangkitan jawaban berbasis LLM dengan sitasi sumber. Evaluasi pada 1.200 pertanyaan menunjukkan peningkatan akurasi faktual sebesar 18,6% dibandingkan baseline fine-tuning, dengan latency rata-rata 820 ms.',
    citations: 29,
    publisher: 'Universitas Brawijaya',
  },
  {
    id: 'p8',
    title: 'Ketahanan UMKM Kopi di Tengah Digitalisasi Rantai Pasok: Studi Kasus Jawa Timur',
    authors: ['Nur Aini Setiawati', 'Hendra Wijaya'],
    year: 2025,
    journal: 'Jurnal Manajemen dan Kewirausahaan',
    doi: '10.9744/jmk.27.2.145-158',
    category: 'manajemen',
    sources: ['Crossref', 'Sinta'],
    openAccess: false,
    abstract:
      'Studi ini meneliti strategi ketahanan 142 UMKM kopi di Jawa Timur dalam menghadapi digitalisasi rantai pasok. Wawancara mendalam dan analisis regresi menunjukkan bahwa adopsi pasar digital dan diversifikasi pemasok meningkatkan ketahanan pendapatan secara signifikan (p<0,05), sementara keterbatasan modal menjadi hambatan utama.',
    citations: 18,
    publisher: 'Petra Christian University',
  },
  {
    id: 'p9',
    title: 'Narasi Lingkungan dalam Media Sosial: Analisis Framing Isu Banjir di Jakarta',
    authors: ['Maya Anggraini', 'Fajar Ramadhan', 'Nina Kartika'],
    year: 2024,
    journal: 'Jurnal Ilmu Sosial dan Ilmu Politik',
    doi: '10.22146/jisp.91234',
    category: 'sosial-hi',
    sources: ['Crossref', 'Sinta', 'Google Scholar'],
    openAccess: true,
    abstract:
      'Penelitian ini menganalisis 3.840 unggahan media sosial terkait banjir di Jakarta selama periode 2023-2024 menggunakan analisis framing dan analisis sentimen. Temuan menunjukkan dominasi narasi individual-responsibel (42%) dibandingkan narasi struktural (28%), yang berkorelasi dengan rendahnya dukungan publik terhadap kebijakan mitigasi struktural.',
    citations: 41,
    publisher: 'Universitas Gadjah Mada',
  },
  {
    id: 'p10',
    title: 'Implementasi Skrining Tuberkulosis Berbasis Kecerdasan Buatan di Puskesmas Perkotaan',
    authors: ['dr. Anindya Puspitasari', 'Prof. Slamet Riyadi', 'Rizky Mahendra'],
    year: 2026,
    journal: 'Jurnal Kesehatan Masyarakat Nasional',
    doi: '10.21109/kesmas.v21i1.8891',
    category: 'kesehatan',
    sources: ['Crossref', 'Europe PMC', 'Sinta'],
    openAccess: true,
    abstract:
      'Studi implementasi ini mengevaluasi model deteksi tuberkulosis dari citra rontgen dada pada 12 puskesmas perkotaan. Model convolutional neural network mencapai sensitivitas 91,4% dan spesifisitas 88,7%, dengan waktu baca rata-rata 12 detik per citra. Integrasi ke alur kerja skrining meningkatkan jumlah kasus terdeteksi awal sebesar 23%.',
    citations: 12,
    publisher: 'Universitas Indonesia',
  },
  {
    id: 'p11',
    title: 'Energy-Efficient Federated Edge Learning for Low-Power IoT Gateways',
    authors: ['Bagas Nugroho', 'Chen Yilin', 'Ayu Wulandari'],
    year: 2025,
    journal: 'Jurnal Teknik Elektro dan Komputer',
    doi: '10.23917/jtektronik.v14i2.7710',
    category: 'teknik-ti',
    sources: ['arXiv', 'Crossref', 'Google Scholar'],
    openAccess: true,
    abstract:
      'We present an energy-aware federated learning scheme for low-power IoT gateways that reduces communication rounds by 37% through adaptive client selection and gradient quantization. Experiments on a 40-node testbed show a 2.1x improvement in battery lifetime with less than 1.3% accuracy loss compared to standard FedAvg.',
    citations: 64,
    publisher: 'Universitas Muhammadiyah Surakarta',
  },
  {
    id: 'p12',
    title: 'Determinan Stunting pada Anak Usia Dua Tahun di Kabupaten Nias: Studi Kohort Retrospektif',
    authors: ['dr. Yohanes Waruwu', 'Eva Damayanti', 'Prof. Retno Widyastuti'],
    year: 2024,
    journal: 'Jurnal Gizi dan Kesehatan Anak',
    doi: '10.30994/jgka.v9i2.331',
    category: 'kesehatan',
    sources: ['Europe PMC', 'Crossref'],
    openAccess: false,
    abstract:
      'Studi kohort retrospektif pada 620 anak usia dua tahun di Kabupaten Nias mengidentifikasi determinan stunting. Analisis multivariat menunjukkan riwayat berat badan lahir rendah (OR=2,94), sanitasi rumah tangga (OR=2,11), dan durasi pemberian ASI eksklusif (OR=1,87) sebagai faktor risiko utama.',
    citations: 37,
    publisher: 'Universitas Sumatera Utara',
  },
]

const CATEGORIES = [
  { id: 'all', label: 'Semua', count: PAPERS.length },
  { id: 'teknik-ti', label: 'Teknik & TI', count: PAPERS.filter((paper) => paper.category === 'teknik-ti').length },
  { id: 'manajemen', label: 'Manajemen', count: PAPERS.filter((paper) => paper.category === 'manajemen').length },
  { id: 'sosial-hi', label: 'Sosial & Humaniora', count: PAPERS.filter((paper) => paper.category === 'sosial-hi').length },
  { id: 'kesehatan', label: 'Kesehatan', count: PAPERS.filter((paper) => paper.category === 'kesehatan').length },
]

const SOURCE_META = [
  { id: 'all', label: 'Semua Sumber', count: PAPERS.length },
  ...SOURCES.map((id) => ({
    id,
    label: id,
    count: PAPERS.filter((paper) => paper.sources.includes(id)).length,
  })),
]

function scenarioFor(req) {
  const value = String((req.headers && req.headers['x-mock-scenario']) || 'default').toLowerCase()
  return ['default', 'upstream-down', 'all-down'].includes(value) ? value : 'default'
}

function upstreamState(scenario) {
  if (scenario === 'upstream-down') {
    const sourceStatus = {}
    const warnings = []
    for (const source of SOURCES) {
      if (FAILED_UPSTREAMS.includes(source)) {
        sourceStatus[source] = 'down'
        warnings.push(`${source} upstream unavailable; results are partial`)
      } else {
        sourceStatus[source] = 'ok'
      }
    }
    return { sourceStatus, warnings, downSources: FAILED_UPSTREAMS }
  }
  const sourceStatus = {}
  for (const source of SOURCES) sourceStatus[source] = 'ok'
  return { sourceStatus, warnings: [], downSources: [] }
}

function positiveInt(raw, fallback) {
  const value = Number.parseInt(String(raw), 10)
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function send(res, status, payload) {
  res.writeHead(status, JSON_HEADERS)
  res.end(JSON.stringify(payload))
}

const server = http.createServer((req, res) => {
  const scenario = scenarioFor(req)
  const url = new URL(req.url || '/', 'http://localhost')
  const segments = url.pathname.split('/').filter(Boolean)

  // all-down: total upstream outage, every documented route fails.
  if (scenario === 'all-down') {
    return send(res, 502, { error: 'All upstream sources are unavailable' })
  }

  const isApi = segments[0] === 'api'

  // @endpoint GET /api/papers?q=&category=&source=&openAccess=&page=&limit=
  if (isApi && segments[1] === 'papers' && segments.length === 2 && req.method === 'GET') {
    const { sourceStatus, warnings, downSources } = upstreamState(scenario)
    let matches = PAPERS.filter(
      (paper) => downSources.length === 0 || paper.sources.some((s) => !downSources.includes(s)),
    )

    const q = (url.searchParams.get('q') || '').trim().toLowerCase()
    if (q) {
      matches = matches.filter((paper) =>
        [paper.title, paper.abstract, paper.journal, paper.doi, paper.publisher, paper.authors.join(' ')]
          .join(' ')
          .toLowerCase()
          .includes(q),
      )
    }

    const category = url.searchParams.get('category')
    if (category && category !== 'all') {
      matches = matches.filter((paper) => paper.category === category)
    }

    const source = url.searchParams.get('source')
    if (source && source !== 'all') {
      matches = matches.filter((paper) => paper.sources.includes(source))
    }

    const openAccess = url.searchParams.get('openAccess')
    if (openAccess === 'true' || openAccess === 'false') {
      const wanted = openAccess === 'true'
      matches = matches.filter((paper) => paper.openAccess === wanted)
    }

    const page = positiveInt(url.searchParams.get('page'), 1)
    const limit = Math.min(positiveInt(url.searchParams.get('limit'), 20), 100)
    const total = matches.length
    const data = matches.slice((page - 1) * limit, page * limit)

    return send(res, 200, {
      data,
      meta: { total, page, limit, sourceStatus, warnings },
    })
  }

  // @endpoint GET /api/papers/:id
  if (isApi && segments[1] === 'papers' && segments.length === 3 && req.method === 'GET') {
    const id = decodeURIComponent(segments[2])
    const paper = PAPERS.find((candidate) => candidate.id === id)
    if (!paper) {
      return send(res, 404, { error: 'Paper not found' })
    }
    return send(res, 200, { data: paper })
  }

  // @endpoint GET /api/sources
  if (isApi && segments[1] === 'sources' && segments.length === 2 && req.method === 'GET') {
    return send(res, 200, { data: SOURCE_META })
  }

  // @endpoint GET /api/categories
  if (isApi && segments[1] === 'categories' && segments.length === 2 && req.method === 'GET') {
    return send(res, 200, { data: CATEGORIES })
  }

  return send(res, 404, { error: 'Endpoint not defined' })
})

server.listen(PORT, () => console.log(`Jurnal Rak mock listening on http://localhost:${PORT}`))
