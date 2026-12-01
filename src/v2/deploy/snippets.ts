import type { Snippet } from "./kit/CodeBlock";

const BASE = "https://api.repeatfree.in/v1";

function pair(path: string, body: string, py: string): Snippet[] {
  return [
    { lang: "curl", label: "cURL", code: `curl ${BASE}${path} \\\n  -H "Authorization: Bearer $REPEATFREE_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${body}'` },
    { lang: "python", label: "Python", code: `from repeatfree import RepeatFree\n\nclient = RepeatFree()  # reads REPEATFREE_API_KEY\n\n${py}` },
  ];
}

/** The code shown for each "Deploy with APIs" card. */
export const API_SNIPPETS: Record<string, Snippet[]> = {
  instant: pair("/calls", '{\n    "agent_id": "agt_123",\n    "to": "+919876543210"\n  }', 'call = client.calls.create(\n    agent_id="agt_123",\n    to="+919876543210",\n)\nprint(call.id, call.status)'),
  batch: pair(
    "/campaigns",
    '{\n    "name": "Diwali follow-up",\n    "agent_id": "agt_123",\n    "contacts": [{ "name": "Ravi", "phone": "+919876543210" }],\n    "window": { "start": "10:00", "end": "19:00" }\n  }',
    'campaign = client.campaigns.create(\n    name="Diwali follow-up",\n    agent_id="agt_123",\n    contacts=[{"name": "Ravi", "phone": "+919876543210"}],\n    window={"start": "10:00", "end": "19:00"},\n)\nclient.campaigns.start(campaign.id)',
  ),
  inbound: pair("/inbound", '{\n    "agent_id": "agt_123",\n    "numbers": ["+914000000100"]\n  }', 'client.inbound.create(\n    agent_id="agt_123",\n    numbers=["+914000000100"],\n)'),
  data: [
    { lang: "curl", label: "cURL", code: `curl "${BASE}/calls?since=2026-11-01" \\\n  -H "Authorization: Bearer $REPEATFREE_API_KEY"` },
    { lang: "python", label: "Python", code: 'from repeatfree import RepeatFree\n\nclient = RepeatFree()\n\nfor call in client.calls.list(since="2026-11-01"):\n    print(call.outcome, call.recording_url, call.transcript)' },
  ],
  sdk: [
    { lang: "python", label: "Python", code: 'from repeatfree.agents import Agent, run\n\nagent = Agent(\n    name="Priya",\n    instructions="Greet the caller and help with orders.",\n    languages=["en", "te"],\n)\n\nrun(agent)  # connects to api.repeatfree.in and takes calls' },
    { lang: "node", label: "Node", code: 'import { Agent, run } from "repeatfree/agents";\n\nconst agent = new Agent({\n  name: "Priya",\n  instructions: "Greet the caller and help with orders.",\n});\n\nawait run(agent);' },
  ],
  dnd: pair("/dnd", '{\n    "phone": "+919876543210",\n    "reason": "Asked not to be called"\n  }', 'client.dnd.add(phone="+919876543210", reason="Asked not to be called")'),
};

/** What "Set up for AI coding tool" copies for each tool. */
export const CODING_TOOLS: { value: string; label: string; text: string }[] = [
  { value: "claude", label: "Claude Code", text: "claude mcp add repeatfree --transport http https://api.repeatfree.in/mcp" },
  { value: "cursor", label: "Cursor", text: '{ "mcpServers": { "repeatfree": { "url": "https://api.repeatfree.in/mcp" } } }' },
  { value: "windsurf", label: "Windsurf", text: '{ "mcpServers": { "repeatfree": { "serverUrl": "https://api.repeatfree.in/mcp" } } }' },
  { value: "vscode", label: "VS Code", text: 'code --add-mcp \'{"name":"repeatfree","type":"http","url":"https://api.repeatfree.in/mcp"}\'' },
];
