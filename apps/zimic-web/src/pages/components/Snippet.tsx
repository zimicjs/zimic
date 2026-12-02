import CodeBlock from '@theme/CodeBlock';
import { ReactNode } from 'react';

interface Props {
  code: string;
  language?: 'ts' | 'bash';
  title?: ReactNode;
}

function Snippet({ code, language = 'ts', title }: Props) {
  return (
    <CodeBlock language={language} title={title} className="mb-0 min-w-0 text-left">
      {code.trim()}
    </CodeBlock>
  );
}

export default Snippet;
