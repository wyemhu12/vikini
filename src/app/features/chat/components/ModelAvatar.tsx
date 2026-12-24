import React from "react";
import { Brain, Flame, Moon, Sparkles, Zap } from "lucide-react";

interface ModelAvatarProps {
  modelName?: string;
  className?: string;
}

// High-Fidelity SVGs with brand-authentic multi-stop linear gradients
const GeminiLogo = ({ className }: { className?: string }) => {
  const id = React.useId();
  const gradId = `gemini-grad-${id}`;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4A89F9" />
          <stop offset="35%" stopColor="#8A66FA" />
          <stop offset="70%" stopColor="#C852CA" />
          <stop offset="100%" stopColor="#EB5757" />
        </linearGradient>
      </defs>
      <path
        d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.93 4.68-.96 2.19-2.58 3.81T4.68 11.04Q2.49 12 0 12q2.49 0 4.68.93a12.3 12.3 0 0 1 3.81 2.58 12.3 12.3 0 0 1 2.55 3.81Z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
};

const AnthropicLogo = ({ className }: { className?: string }) => {
  const id = React.useId();
  const gradId = `claude-grad-${id}`;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#E09277" />
          <stop offset="100%" stopColor="#CC785C" />
        </linearGradient>
      </defs>
      <path
        d="M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.541Zm-.4734 3.7663 2.5824 6.7024H4.6393Z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
};

const DeepSeekLogo = ({ className }: { className?: string }) => {
  const id = React.useId();
  const gradId = `deepseek-grad-${id}`;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#00D2FF" />
          <stop offset="100%" stopColor="#0066FF" />
        </linearGradient>
      </defs>
      <path
        d="M23.748 4.651c-.254-.124-.364.113-.512.233-.051.04-.094.09-.137.137-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.155-.708-.311-.955-.65-.172-.24-.219-.509-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.094.172.187.129.323-.082.28-.18.553-.266.833-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836.27-.098.094-.433-.778-.428-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136 9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653 1.857 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.132-.284 4.994-1.86.47.234.962.328 1.78.398.629.058 1.235-.031 1.705-.129.735-.155.684-.836.418-.961-2.155-1.004-1.682-.595-2.112-.926 1.095-1.295 2.768-3.598 3.284-6.733.05-.346.115-.834.108-1.114-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0-.877-.113c-.99.034-2.023.238-3.13.626a1.3 1.3 0 0 1-.22.046c-.161 0-.306-.118-.38-.288-.04-.094-.055-.205.004-.296.004-.012.012-.02.016-.035.83-1.408 1.95-2.151 3.253-2.31 1.432-.172 2.87.26 4.341 1.15.508.312.98.674 1.403 1.09.28.275.534.57.77.893zM10.875 14.802c.004 0 .012 0 .02.004.148.02.261.129.3.266.027.136-.008.28-.106.386a3.5 3.5 0 0 1-.24.234 8 8 0 0 1-1.25.86c-1.39.756-3.082.91-4.707.388a10 10 0 0 1-3.235-1.921 5 5 0 0 1-.586-.593c-.098-.124-.106-.296-.02-.432a.37.37 0 0 1 .305-.175c.105 0 .207.039.297.11a5 5 0 0 0 .562.43 10 10 0 0 0 2.914 1.456c1.399.414 2.852.336 4.093-.203a7 7 0 0 0 1.258-.73c.12-.09.253-.105.395-.08zm-.55 3.195c-.145-.043-.309 0-.406.12-.102.13-.098.31.02.435.538.57 1.139.99 1.847 1.298a4.9 4.9 0 0 0 2.21.36c.866-.067 1.696-.345 2.454-.806.128-.08.277-.074.405.024.114.094.157.25.106.39-.028.083-.075.145-.145.197-.852.613-1.802 1-2.825 1.157a5 5 0 0 1-2.571-.24 6 6 0 0 1-2.023-1.294 1.5 1.5 0 0 1-.168-.192c-.066-.086-.062-.21-.012-.293a.35.35 0 0 1 .28-.168c.118-.01.235.04.318.125a4 4 0 0 0 .51.488z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
};

const OpenAILogo = ({ className }: { className?: string }) => {
  const id = React.useId();
  const gradId = `openai-grad-${id}`;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1DD1A1" />
          <stop offset="100%" stopColor="#10A37F" />
        </linearGradient>
      </defs>
      <path
        d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2057 5.9847 5.9847 0 0 0 3.998-2.9001 6.0557 6.0557 0 0 0-.7478-7.0731zM11.444 22.2595c-1.8906 0-3.6195-1.0478-4.321-2.7302l7.1082-4.1039v-8.216l2.1246 1.2267v8.6186c-.0045 2.87-2.327 5.1973-5.1947 5.2048H11.444zm-7.6401-4.238c-.9453-1.6366-.9453-3.6923 0-5.3289l7.1082 4.1039v8.216l-2.1246-1.2267v-8.6186c-1.4373-.8306-2.3275-2.3734-2.323-4.032v-2.036L2.376 9.6897c-1.8907.8288-2.9377 2.8715-2.5852 4.927.3524 2.0555 1.8398 3.738 3.8824 4.3986l.1309.0342v-1.028zM3.8039 5.5815c.9453-1.6366 2.6687-2.6844 4.5593-2.6844h1.025v8.216L2.274 6.985v-2.0556C2.2696 2.06 4.5824-.2658 7.452-.2704c1.6586-.0045 3.2014.8857 4.032 2.323L13.5204 4.177 6.4122 8.281v-2.6995zM20.1961 18.4185c-.9453 1.6366-2.6687 2.6844-4.5593 2.6844h-1.025v-8.216l7.1142 4.1281v2.0556c.0044 2.8694-2.3084 5.1952-5.178 5.1998-1.6586.0045-3.2014-.8857-4.032-2.323L10.4796 19.823l7.1082-4.1039v2.6995zM22.569 8.2036c.9453 1.6366.9453 3.6923 0 5.3289l-7.1082-4.1039v-8.216l2.1246 1.2267v8.6186c1.4373.8306 2.3275 2.3734 2.323 4.032v2.036l4.088-2.3592c1.8907-.8288 2.9377-2.8715 2.5852-4.927-.3524-2.0555-1.8398-3.738-3.8824-4.3986l-.1309-.0342v1.028zM12.556 1.7405c1.8906 0 3.6195 1.0478 4.321 2.7302l-7.1082 4.1039v8.216L7.6442 15.564V6.9454c.0045-2.87 2.327-5.1973 5.1947-5.2048h-.283zm-1.112 11.2335L7.9622 10.963 12 8.6322l4.0378 2.3308-3.4818 2.011-1.112.643z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
};

const FastInferenceLogo = ({ className }: { className?: string }) => {
  const id = React.useId();
  const gradId = `fast-grad-${id}`;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FB923C" />
          <stop offset="100%" stopColor="#F97316" />
        </linearGradient>
      </defs>
      <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" fill={`url(#${gradId})`} />
    </svg>
  );
};

const GenericAiLogo = ({ className }: { className?: string }) => {
  const id = React.useId();
  const gradId = `brain-grad-${id}`;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#C084FC" />
          <stop offset="100%" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <Brain className={className} style={{ stroke: `url(#${gradId})` }} />
    </svg>
  );
};

const GlmLogo = ({ className }: { className?: string }) => {
  const id = React.useId();
  const gradId = `glm-grad-${id}`;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      data-testid="glm-logo"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E40AF" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
      </defs>
      <path
        d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"
        stroke={`url(#${gradId})`}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export function ModelAvatar({ modelName, className = "" }: ModelAvatarProps) {
  if (!modelName) {
    return <span className={`font-black tracking-tighter ${className}`}>AI</span>;
  }

  const name = modelName.toLowerCase();

  // Gemini models
  if (name.includes("gemini") || name.includes("google")) {
    return <GeminiLogo className={className} />;
  }

  // Claude / Anthropic
  if (name.includes("claude") || name.includes("anthropic")) {
    return <AnthropicLogo className={className} />;
  }

  // DeepSeek
  if (name.includes("deepseek")) {
    return <DeepSeekLogo className={className} />;
  }

  // OpenAI / GPT
  if (
    name.includes("gpt") ||
    name.includes("openai") ||
    name.includes("o1") ||
    name.includes("o3")
  ) {
    return <OpenAILogo className={className} />;
  }

  // Groq / Llama (fast inference)
  if (name.includes("groq") || name.includes("llama") || name.includes("mixtral")) {
    return <FastInferenceLogo className={className} />;
  }

  // GLM / Z.ai
  if (name.includes("glm") || name.includes("z-ai") || name.includes("zhipu")) {
    return <GlmLogo className={className} />;
  }

  // Kimi (Moonshot)
  if (name.includes("kimi")) {
    return (
      <Moon
        aria-hidden="true"
        focusable="false"
        data-testid="kimi-logo"
        className={`text-(--accent) ${className}`}
      />
    );
  }

  // Qwen
  if (name.includes("qwen")) {
    return (
      <Sparkles
        aria-hidden="true"
        focusable="false"
        data-testid="qwen-logo"
        className={`text-(--accent) ${className}`}
      />
    );
  }

  // MiMo (Xiaomi / OpenUncensored)
  if (name.includes("mimo")) {
    return (
      <Zap
        aria-hidden="true"
        focusable="false"
        data-testid="mimo-logo"
        className={`text-(--accent) ${className}`}
      />
    );
  }

  // Mistral / Venice AI
  if (name.includes("mistral") || name.includes("venice")) {
    return (
      <Flame
        aria-hidden="true"
        focusable="false"
        data-testid="mistral-logo"
        className={`text-(--accent) ${className}`}
      />
    );
  }

  // Default / Generic AI
  return <GenericAiLogo className={className} />;
}
