// Run computation outside UI thread. Pinned runtime, no API keys or remote inference.
import { WebWorkerMLCEngineHandler } from 'https://esm.sh/@mlc-ai/web-llm@0.2.89?bundle';
const handler = new WebWorkerMLCEngineHandler();
self.onmessage = event => handler.onmessage(event);
