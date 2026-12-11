import { z } from "zod";

// The same schemas can run in a browser that disallows dynamic code evaluation.
z.config({ jitless: true });

export { z };
