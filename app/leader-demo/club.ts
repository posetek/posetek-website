export const organizationId = "redwood-demo";
export const organizationName = "Redwood United SC";
export const uid = "demo-director";

const rosters = [
  ["U13 Girls Elite", "Maya Hart", "Amelia Lily Nora Sophia Ava Isla Sofia Naomi Alice Hannah Riley Lucy Olivia Camila Grace Evelyn Leah"],
  ["U13 Boys Premier", "Luis Reyes", "Noah Milo Carter James Oliver Caleb Nico Andre Mateo Julian Isaac Jalen Ellis Samuel Oscar Liam"],
  ["U14 Girls Premier", "Priya Shah", "Sienna Kira Sydney Eden Zoey Elise Asha Chloe Harper Ella Morgan Quinn Erin Avery Luna"],
  ["U15 Boys Elite", "Kai Walker", "Miles Gabriel Theo Elias Max Ryan Alex Hugo Daniel Owen Blake Lucas Henry Leo Jordan Ethan Aaron Logan"],
  ["U16 Girls Elite", "Sasha Brooks", "Violet Bella Jane Emma Clara Iris Esme Aria Jade Rose Julia June"],
];
const surnames = "Ortiz Park Hughes Silva Santos Chen Dawson Reed Suzuki Patel Moreno Scott Miller Evans Patel Wilson Tran Diaz".split(" ");
export const teams = rosters.map(([name, coachName, names], index) => ({
  id: name.toLowerCase().replaceAll(" ", "-"),
  name, coachName, coachUid: "coach-" + index,
  players: names.split(" ").map((firstName, number) => ({
    id: `player-${index}-${number}`, firstName, lastName: surnames[(index * 5 + number) % surnames.length],
  })),
}));
