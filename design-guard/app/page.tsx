"use client";

import { useState } from "react";

interface Difference {
  element: string;
  propriete: string;
  attendu: string;
  actuel: string;
  impact: string;
  coordinates?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

interface AnalysisMetrics {
  pixelDifferencePercentage: number;
  dimensionMatch: boolean;
  colorSimilarity: number;
  structuralScore: number;
  overallScore: number;
  details: {
    figmaSize: { width: number; height: number };
    localSize: { width: number; height: number };
    totalPixelsDifferent: number;
    totalPixels: number;
    dominantColorsFigma: Array<{ color: string; percentage: number }>;
    dominantColorsLocal: Array<{ color: string; percentage: number }>;
  };
}

interface ViewportResult {
  viewport: {
    name: string;
    width: number;
    height: number;
  };
  differences: Difference[];
  annotatedImage: string | null;
  metrics: AnalysisMetrics;
}

interface AnalysisResult {
  desktop: ViewportResult | null;
  mobile: ViewportResult | null;
}

export default function DesignGuard() {
  const [localUrl, setLocalUrl] = useState("http://localhost:3000");
  const [figmaFileId, setFigmaFileId] = useState("");
  const [figmaNodeIdDesktop, setFigmaNodeIdDesktop] = useState("");
  const [figmaNodeIdMobile, setFigmaNodeIdMobile] = useState("");
  const [testMobile, setTestMobile] = useState(true);
  
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    setError("");

    // Validation et nettoyage de l'URL
    let cleanUrl = localUrl.trim();
    
    // Si l'URL ne commence pas par http:// ou https://, l'ajouter
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = 'http://' + cleanUrl;
    }

    // Vérifier que l'URL est valide
    try {
      new URL(cleanUrl);
    } catch {
      setError("❌ URL invalide. Exemple : http://localhost:3000 ou localhost:3000");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          localUrl: cleanUrl, 
          figmaFileId, 
          figmaNodeIdDesktop,
          figmaNodeIdMobile: testMobile ? figmaNodeIdMobile : undefined
        }),
      });

      const data = await res.json();
      
      if (data.error) {
        setError("❌ Erreur : " + data.error);
      } else {
        setResult(data);
      }
    } catch (err) {
      console.error("Erreur lors de l'appel API:", err);
      setError("❌ Aïe, le serveur n'a pas répondu.");
    } finally {
      setLoading(false);
    }
  };

  const renderViewportAnalysis = (viewport: ViewportResult) => {
    const isMobile = viewport.viewport.width <= 768;
    
    return (
      <div className="space-y-6">
        {/* Métriques */}
        <div className="grid grid-cols-4 gap-3">
          <div className="bg-white border border-gray-200 rounded-lg p-3 text-center">
            <div className="text-xs text-gray-500 mb-1">📊 Score</div>
            <div className={`text-2xl font-bold ${
              viewport.metrics.overallScore >= 95 ? 'text-green-600' :
              viewport.metrics.overallScore >= 80 ? 'text-yellow-600' :
              'text-red-600'
            }`}>
              {viewport.metrics.overallScore}%
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg p-3 text-center">
            <div className="text-xs text-gray-500 mb-1">🎨 Pixels</div>
            <div className="text-2xl font-bold text-indigo-600">
              {viewport.metrics.pixelDifferencePercentage}%
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg p-3 text-center">
            <div className="text-xs text-gray-500 mb-1">🌈 Couleurs</div>
            <div className="text-2xl font-bold text-purple-600">
              {viewport.metrics.colorSimilarity}%
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg p-3 text-center">
            <div className="text-xs text-gray-500 mb-1">📐 Structure</div>
            <div className="text-2xl font-bold text-blue-600">
              {viewport.metrics.structuralScore}%
            </div>
          </div>
        </div>

        {/* Image annotée */}
        {viewport.annotatedImage && (
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="bg-gray-800 px-4 py-2 flex items-center justify-between">
              <span className="text-white font-medium text-sm">📸 Capture annotée</span>
              <span className="text-white/70 text-xs">
                {viewport.viewport.width} × {viewport.viewport.height}px
              </span>
            </div>
            <div className={`p-4 ${isMobile ? 'flex justify-center' : ''}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img 
                src={`data:image/png;base64,${viewport.annotatedImage}`}
                alt={`${viewport.viewport.name} annoté`}
                className={`rounded border border-gray-200 ${isMobile ? '' : 'w-full'}`}
                style={isMobile ? { maxWidth: '375px', width: '100%' } : undefined}
              />
            </div>
          </div>
        )}

      {/* Liste des différences */}
      {viewport.differences.length > 0 && (
        <div>
          <h3 className="font-bold text-gray-900 mb-3">
            🔍 {viewport.differences.length} différence{viewport.differences.length > 1 ? 's' : ''} détectée{viewport.differences.length > 1 ? 's' : ''}
          </h3>
          <div className="space-y-3">
            {viewport.differences.map((diff, index) => (
              <div key={index} className="bg-white border border-gray-200 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <div className="shrink-0 w-6 h-6 bg-red-100 text-red-600 rounded-full flex items-center justify-center font-bold text-xs">
                    {index + 1}
                  </div>
                  <div className="flex-1">
                    <h4 className="font-bold text-gray-900 mb-2">{diff.element}</h4>
                    <div className="grid grid-cols-2 gap-2 mb-2 text-sm">
                      <div className="p-2 bg-red-50 border border-red-200 rounded">
                        <div className="text-xs font-semibold text-red-700 mb-0.5">❌ Actuel</div>
                        <code className="text-red-900 text-xs">{diff.actuel}</code>
                      </div>
                      <div className="p-2 bg-green-50 border border-green-200 rounded">
                        <div className="text-xs font-semibold text-green-700 mb-0.5">✅ Attendu</div>
                        <code className="text-green-900 text-xs">{diff.attendu}</code>
                      </div>
                    </div>
                    <div className="text-xs text-gray-600 mb-1">
                      <span className="font-semibold">Propriété:</span> <code className="bg-gray-100 px-1 rounded">{diff.propriete}</code>
                    </div>
                    <div className="text-xs text-blue-900 bg-blue-50 p-2 rounded border-l-2 border-blue-400">
                      {diff.impact}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {viewport.differences.length === 0 && (
        <div className="p-6 bg-green-50 border border-green-200 rounded-lg text-center">
          <p className="text-green-700 font-semibold">🎉 Aucune différence ! Pixel-perfect !</p>
        </div>
      )}
    </div>
  );
};

  return (
    <main className="min-h-screen bg-gray-50 p-8 font-sans text-gray-900">
      <div className="max-w-3xl mx-auto bg-white p-8 rounded-xl shadow-lg border border-gray-100">
        <h1 className="text-3xl font-bold mb-2 text-indigo-600">✨ DesignGuard AI</h1>
        <p className="text-gray-500 mb-8">Le détecteur d incohérences Pixel-Perfect pour l équipe Front.</p>

        <form onSubmit={handleAnalyze} className="space-y-6">
          <div>
            <label className="block text-sm font-semibold mb-2">URL de ton site en local</label>
            <input 
              type="text" 
              value={localUrl}
              onChange={(e) => setLocalUrl(e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
              placeholder="http://localhost:3000/page ou localhost:3002/path"
              required
            />
            <p className="text-xs text-gray-500 mt-1">
              Format accepté : <code className="bg-gray-100 px-1 rounded">http://localhost:PORT/path</code> ou <code className="bg-gray-100 px-1 rounded">localhost:PORT/path</code>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold mb-2">Figma File ID</label>
              <input 
                type="text" 
                value={figmaFileId}
                onChange={(e) => setFigmaFileId(e.target.value)}
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                placeholder="Ex: 8XyAabc123..."
                required
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-2">Figma Node ID (Desktop)</label>
              <input 
                type="text" 
                value={figmaNodeIdDesktop}
                onChange={(e) => setFigmaNodeIdDesktop(e.target.value)}
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                placeholder="Ex: 1:2 (ou 1-2)"
                required
              />
            </div>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input 
                type="checkbox"
                checked={testMobile}
                onChange={(e) => setTestMobile(e.target.checked)}
                className="w-4 h-4 text-indigo-600 rounded"
              />
              <span className="text-sm font-semibold text-blue-900">📱 Vérifier aussi la version Mobile</span>
            </label>
            
            {testMobile && (
              <div className="mt-3">
                <label className="block text-sm font-semibold mb-2 text-blue-900">Figma Node ID (Mobile)</label>
                <input 
                  type="text" 
                  value={figmaNodeIdMobile}
                  onChange={(e) => setFigmaNodeIdMobile(e.target.value)}
                  className="w-full p-3 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="Ex: 2:5 (ou 2-5)"
                  required={testMobile}
                />
                <p className="text-xs text-blue-700 mt-1">
                  💡 Node ID de votre maquette mobile dans Figma
                </p>
              </div>
            )}
          </div>

          <button 
            type="submit" 
            disabled={loading}
            className="w-full bg-indigo-600 text-white font-bold py-3 px-4 rounded-lg hover:bg-indigo-700 transition disabled:bg-indigo-300 flex justify-center items-center"
          >
            {loading ? (
              <span className="animate-pulse">📸 Analyse IA en cours (ça prend 10-15 sec)...</span>
            ) : (
              "Lancer l'analyse visuelle"
            )}
          </button>
        </form>

        {error && (
          <div className="mt-8 p-6 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-700">{error}</p>
          </div>
        )}

        {result && (result.desktop || result.mobile) && (
          <div className="mt-8 space-y-8">
            {/* Desktop Analysis */}
            {result.desktop && (
              <div className="border-2 border-indigo-200 rounded-xl p-6 bg-linear-to-br from-indigo-50 to-white">
                <h2 className="text-2xl font-bold text-indigo-900 mb-4 flex items-center gap-2">
                  🖥️ Analyse Desktop (1920x1080)
                </h2>
                {renderViewportAnalysis(result.desktop)}
              </div>
            )}

            {/* Mobile Analysis */}
            {result.mobile && (
              <div className="border-2 border-green-200 rounded-xl p-6 bg-linear-to-br from-green-50 to-white">
                <h2 className="text-2xl font-bold text-green-900 mb-4 flex items-center gap-2">
                  📱 Analyse Mobile (375x667)
                </h2>
                {renderViewportAnalysis(result.mobile)}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}