import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { Loader2, FileText } from "lucide-react";

// NOTE: Client-side key storage is not recommended for production. Kept for MVP per user request.
const OPENROUTER_API_KEY = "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";
const DEFAULT_MODEL = "google/gemini-2.0-flash-exp:free";

interface AnalysisResult {
  similarityScore: number;
  sharedTopics: string;
  keyDifferences: string;
}

function sleep(ms: number) {
  return new Promise((res) => setTimeout(res, ms));
}

function extractJSONFromContent(content: string) {
  const codeBlock = content.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
  if (codeBlock) return JSON.parse(codeBlock[1]);
  const plainJson = content.match(/(\{[\s\S]*\})/);
  if (plainJson) return JSON.parse(plainJson[1]);
  throw new Error("Invalid response format: could not find JSON payload");
}

const Index = () => {
  const [outlineA, setOutlineA] = useState("");
  const [outlineB, setOutlineB] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const { toast } = useToast();

  const callOpenRouter = async ({ model }: { model: string }) => {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content:
              "You are an expert educational analyst. Analyze course outlines and provide similarity scores with insights.",
          },
          {
            role: "user",
            content: `Compare these two course outlines and respond in JSON format with exactly these fields:
{
  "similarityScore": <number 0-100>,
  "sharedTopics": "<brief summary of common topics>",
  "keyDifferences": "<brief summary of unique differences>"
}

Course Outline A:
${outlineA}

Course Outline B:
${outlineB}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      const err: any = new Error(`API error: ${response.status} - ${text}`);
      err.status = response.status;
      err.details = text;
      throw err;
    }

    const data = await response.json();
    const content: string = data.choices?.[0]?.message?.content ?? "";
    const parsed = extractJSONFromContent(content);
    return parsed as AnalysisResult;
  };

  const analyzeOutlines = async () => {
    if (!outlineA.trim() || !outlineB.trim()) {
      toast({
        title: "Missing Input",
        description: "Please provide both course outlines.",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      // Retry on 429 with exponential backoff
      const maxRetries = 3;
      let lastErr: any = null;
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
          console.log(`Analyze attempt ${attempt + 1}`);
          const parsed = await callOpenRouter({ model: DEFAULT_MODEL });
          setResult(parsed);
          toast({ title: "Analysis Complete", description: `Similarity score: ${parsed.similarityScore}%` });
          return; // success
        } catch (e: any) {
          lastErr = e;
          const isRateLimited = e?.status === 429 || /rate-limited/i.test(e?.message ?? "");
          if (isRateLimited && attempt < maxRetries - 1) {
            const delay = Math.round(1000 * Math.pow(2, attempt) + Math.random() * 300);
            console.warn(`Rate limited. Retrying in ${delay}ms...`);
            toast({ title: "Rate limited", description: `Retrying in ${Math.ceil(delay / 1000)}s...` });
            await sleep(delay);
            continue;
          }
          throw e;
        }
      }
      throw lastErr;
    } catch (error: any) {
      console.error("Analysis error:", error);
      if (error?.status === 429) {
        toast({
          title: "Analysis Failed",
          description:
            "Rate limit hit by the model. Please wait a moment and try again, or switch models.",
          variant: "destructive",
        });
      } else if (error?.status === 402) {
        toast({
          title: "Payment Required",
          description: "The API workspace may be out of credits.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Analysis Failed",
          description: error instanceof Error ? error.message : "Unable to analyze outlines. Please try again.",
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        <header className="text-center mb-12">
          <h1 className="text-4xl font-bold text-primary mb-2 flex items-center justify-center gap-2">
            <FileText className="h-8 w-8" />
            OutlineMatch
          </h1>
          <p className="text-muted-foreground">AI-powered course outline similarity analysis</p>
        </header>

        <div className="grid md:grid-cols-2 gap-6 mb-8">
          <Card>
            <CardHeader>
              <CardTitle>Course Outline A</CardTitle>
              <CardDescription>Paste or type the first course outline</CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea
                placeholder="Enter course outline..."
                value={outlineA}
                onChange={(e) => setOutlineA(e.target.value)}
                className="min-h-[300px] font-mono text-sm"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Course Outline B</CardTitle>
              <CardDescription>Paste or type the second course outline</CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea
                placeholder="Enter course outline..."
                value={outlineB}
                onChange={(e) => setOutlineB(e.target.value)}
                className="min-h-[300px] font-mono text-sm"
              />
            </CardContent>
          </Card>
        </div>

        <div className="text-center mb-8">
          <Button onClick={analyzeOutlines} disabled={loading} size="lg" className="min-w-[200px]">
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Analyzing...
              </>
            ) : (
              "Compare Outlines"
            )}
          </Button>
        </div>

        {result && (
          <Card className="border-primary/20">
            <CardHeader>
              <CardTitle>Analysis Results</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium">Similarity Score</span>
                  <span className="text-2xl font-bold text-primary">{result.similarityScore}%</span>
                </div>
                <Progress value={result.similarityScore} className="h-3" />
              </div>

              <div className="space-y-4">
                <div>
                  <h3 className="font-semibold text-lg mb-2 text-accent">Shared Topics</h3>
                  <p className="text-muted-foreground">{result.sharedTopics}</p>
                </div>

                <div>
                  <h3 className="font-semibold text-lg mb-2 text-accent">Key Differences</h3>
                  <p className="text-muted-foreground">{result.keyDifferences}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};

export default Index;
