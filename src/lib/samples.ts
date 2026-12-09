export interface Sample {
  id: string;
  title: string;
  description: string;
  source: string;
}

/** Programs from the reference repo: sample/add2num.txt, anbn.txt, unary2bin.txt. */
export const SAMPLES: Sample[] = [
  {
    id: "add2num",
    title: "Сложение",
    description: "5 + 3 = 8 в унарной системе",
    source: `111110111
q0 1 1 r q0
q0 0 1 r q1
q1 1 1 r q1
q1 _ _ l q2
q2 1 0 l q3
q3 1 1 l q3
q3 _ _ r q4`,
  },
  {
    id: "anbn",
    title: "aⁿbⁿ",
    description: "a⁵b⁵ принимается",
    source: `aaaaabbbbb
q0 a x r q1
q1 a a r q1
q1 y y r q1
q1 b y l q2
q2 a a l q2
q2 y y l q2
q2 x x r q0
q0 y y r q3
q3 y y r q3
q3 _ _ l q4
accept q4`,
  },
  {
    id: "unary2bin",
    title: "Унарная → двоичная",
    description: "13 → 1101",
    source: `1111111111111
q0 1 x l q1
q0 x x r q0
q0 y y r q0
q0 _ _ l q2
q1 x x l q1
q1 z y l q1
q1 _ z r q0
q1 y z r q0
q2 x x l q2
q2 y 0 l q2
q2 z 1 l q2
q2 _ _ s q3`,
  },
];
