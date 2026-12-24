// ゲームロジックの公開 API(rules.md v0.2。カードの効果は段階3で足す)
export { applyMove, getOptions, isGameOver } from './engine';
export { replay } from './history';
export { finalScores, scoreBreakdown, winners, type ScoreBreakdown } from './score';
export { createGame } from './setup';
export { viewFor, type GameView, type PlayerView, type Progress } from './view';
export type {
  GameConfig,
  GameEvent,
  GameState,
  Option,
  OptionKind,
  Pending,
  Phase,
  PlayerState,
  Reason,
  SecretInPlay,
  SpecialtyInPlay,
  StapleOnShelf,
  Task,
  TownSpaceKey,
} from './types';
