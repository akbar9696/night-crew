// TODO: load greeting from config
export function greet(name) {
  return `hello ${name}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(greet("crew"));
}
