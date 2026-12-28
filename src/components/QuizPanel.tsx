import { useEffect, useRef, useState } from 'react';
import { type Atlas, LAYERS } from '../atlas';
import { lectureName } from '../lectures';
import {
  type Quiz,
  type QuizMode,
  type QuizSetup,
  ROUND_LENGTH,
  isAnswered,
  isFinished,
  missedIds,
  quizPool,
} from '../quiz';

interface Props {
  atlas: Atlas;
  /** null while the person is choosing what to be quizzed on. */
  quiz: Quiz | null;
  onStart(setup: QuizSetup): void;
  onAnswer(id: string | null): void;
  onNext(): void;
  onRetryMissed(): void;
  onSetup(): void;
  onReview(id: string): void;
  onExit(): void;
}

const MODES: { id: QuizMode; label: string; hint: string }[] = [
  { id: 'find', label: 'Find it', hint: 'You get a name. Click that structure on the model.' },
  { id: 'name', label: 'Name it', hint: 'A structure lights up. Choose its name.' },
];

export function QuizPanel(props: Props) {
  const { quiz, onExit } = props;
  return (
    <aside className="detail quiz" aria-label="Quiz">
      <article>
        <button className="exit" onClick={onExit}>
          Leave quiz
        </button>
        {!quiz ? (
          <Setup {...props} />
        ) : isFinished(quiz) ? (
          <Results {...props} quiz={quiz} />
        ) : (
          <Ask {...props} quiz={quiz} />
        )}
      </article>
    </aside>
  );
}

function Setup({ atlas, onStart }: Props) {
  const [mode, setMode] = useState<QuizMode>('find');
  const [topic, setTopic] = useState('all');
  const [coreOnly, setCoreOnly] = useState(true);
  const count = quizPool(atlas, { topic, coreOnly }).length;
  return (
    <>
      <h2>Quiz yourself</h2>
      <div>
        <div className="segmented" role="group" aria-label="Kind of quiz">
          {MODES.map(({ id, label }) => (
            <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>
              {label}
            </button>
          ))}
        </div>
        <p className="hint">{MODES.find((m) => m.id === mode)!.hint}</p>
      </div>
      <label className="field" htmlFor="quiz-topic">
        Topic
        <select id="quiz-topic" value={topic} onChange={(event) => setTopic(event.target.value)}>
          <option value="all">Everything</option>
          {atlas.lectures.map((lecture) => (
            <option key={lecture.id} value={`lecture:${lecture.id}`}>
              {lectureName(lecture)}
            </option>
          ))}
          {LAYERS.map((layer) => (
            <option key={layer.id} value={layer.id}>
              {layer.name}
            </option>
          ))}
        </select>
      </label>
      <label className="core-filter">
        <input
          id="quiz-core"
          type="checkbox"
          checked={coreOnly}
          onChange={(event) => setCoreOnly(event.target.checked)}
        />
        Step 1 core only
      </label>
      <button className="primary" disabled={!count} onClick={() => onStart({ mode, topic, coreOnly })}>
        Start {Math.min(count, ROUND_LENGTH) || ''} questions
      </button>
      <p className="hint">
        {count
          ? `Picked at random from ${count} structures with their own 3D model.`
          : 'No structure here has its own 3D model. Choose another topic or turn off “Step 1 core only”.'}
      </p>
    </>
  );
}

function Ask({ atlas, quiz, onAnswer, onNext }: Props & { quiz: Quiz }) {
  const question = quiz.questions[quiz.index];
  const target = atlas.byId.get(question.id)!;
  const answered = isAnswered(quiz);
  const given = answered ? quiz.answers[quiz.index] : undefined;
  const right = given === question.id;
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (answered) next.current?.focus();
  }, [answered]);

  return (
    <>
      <p className="trail">
        Question {quiz.index + 1} of {quiz.questions.length}
      </p>
      {quiz.mode === 'find' ? (
        <>
          <h2>Find: {target.name}</h2>
          {!answered && (
            <p>
              Click it on the model. If something is in the way, use Dissect or Slice, then turn Dissect off
              to answer.
            </p>
          )}
        </>
      ) : (
        <>
          <h2>What is the green structure?</h2>
          <div className="choices">
            {question.choices.map((id) => (
              <button
                key={id}
                disabled={answered}
                className={answered ? (id === question.id ? 'right' : id === given ? 'wrong' : '') : ''}
                onClick={() => onAnswer(id)}
              >
                {atlas.byId.get(id)!.name}
              </button>
            ))}
          </div>
        </>
      )}
      <div role="status">
        {answered && (
          <p className={`verdict ${right ? 'right' : 'wrong'}`}>
            {right
              ? 'Correct.'
              : given
                ? `Not quite. ${quiz.mode === 'find' ? 'You clicked' : 'You chose'} ${atlas.byId.get(given)!.name}. The green one is ${target.name}.`
                : `The green one is ${target.name}.`}
          </p>
        )}
      </div>
      {answered ? (
        <button className="primary" ref={next} onClick={onNext}>
          {quiz.index + 1 === quiz.questions.length ? 'See results' : 'Next question'}
        </button>
      ) : (
        <button onClick={() => onAnswer(null)}>Show me</button>
      )}
    </>
  );
}

function Results({ atlas, quiz, onRetryMissed, onSetup, onReview }: Props & { quiz: Quiz }) {
  const missed = missedIds(quiz);
  return (
    <>
      <h2>
        {quiz.questions.length - missed.length} of {quiz.questions.length} correct
      </h2>
      {missed.length > 0 ? (
        <section>
          <h3>Look at these again</h3>
          <ul className="links">
            {missed.map((id) => (
              <li key={id}>
                <button className="link" onClick={() => onReview(id)}>
                  {atlas.byId.get(id)!.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p>You got every one.</p>
      )}
      {missed.length > 0 && (
        <button className="primary" onClick={onRetryMissed}>
          Practice the ones you missed
        </button>
      )}
      <button onClick={onSetup}>New quiz</button>
    </>
  );
}
