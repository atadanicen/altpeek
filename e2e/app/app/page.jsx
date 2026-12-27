import { Counter } from "./counter";

export default function Page() {
  return (
    <main>
      <h1>Server heading</h1>
      <Counter />
      <div style={{ height: 3000 }} />
    </main>
  );
}
