class HiddenMarkovModel:
    def __init__(self, states, observations, start_prob, trans_prob, emit_prob):
        """
        states: list of hidden states
        observations: list of observable states
        start_prob: dict of {state: probability}
        trans_prob: dict of {state: {state: probability}}
        emit_prob: dict of {state: {observation: probability}}
        """
        self.states = states
        self.observations = observations
        self.start_prob = start_prob
        self.trans_prob = trans_prob
        self.emit_prob = emit_prob

    def run_forward(self, obs_sequence):
        """
        Runs the Forward algorithm to compute the posterior probability distribution 
        over hidden states at the current step given the observation history.
        """
        if not obs_sequence:
            return self.start_prob.copy()

        # Step 1: Initialize beliefs with P(S_1) * P(O_1 | S_1)
        o_first = obs_sequence[0]
        beliefs = {}
        for s in self.states:
            beliefs[s] = self.start_prob.get(s, 0.0) * self.emit_prob.get(s, {}).get(o_first, 1e-6)

        # Normalize
        total = sum(beliefs.values())
        if total > 0:
            beliefs = {s: p / total for s, p in beliefs.items()}
        else:
            beliefs = {s: 1.0 / len(self.states) for s in self.states}

        # Step 2: Iterate for subsequent observations
        for o in obs_sequence[1:]:
            next_beliefs = {}
            for s_next in self.states:
                # Sum P(S_t = s_prev | O_{1:t-1}) * P(S_t+1 = s_next | S_t = s_prev)
                trans_sum = sum(beliefs[s_prev] * self.trans_prob.get(s_prev, {}).get(s_next, 0.0) for s_prev in self.states)
                next_beliefs[s_next] = trans_sum * self.emit_prob.get(s_next, {}).get(o, 1e-6)

            # Normalize
            total = sum(next_beliefs.values())
            if total > 0:
                beliefs = {s: p / total for s, p in next_beliefs.items()}
            else:
                beliefs = {s: 1.0 / len(self.states) for s in self.states}

        return beliefs

    def predict_next(self, obs_sequence):
        """
        Predicts:
          1. The next hidden state.
          2. The next observation sequence.
        """
        curr_beliefs = self.run_forward(obs_sequence)

        # 1. Predict next hidden state: P(S_t+1 = s_next | O_{1:t}) = sum_s P(S_t = s | O_{1:t}) * P(S_t+1 = s_next | S_t = s)
        next_state_probs = {}
        for s_next in self.states:
            next_state_probs[s_next] = sum(curr_beliefs[s] * self.trans_prob.get(s, {}).get(s_next, 0.0) for s in self.states)

        predicted_hidden_state = max(next_state_probs, key=next_state_probs.get)

        # 2. Predict next observation: P(O_t+1 = o | O_{1:t}) = sum_s P(S_t+1 = s | O_{1:t}) * P(O_t+1 = o | S_t+1 = s)
        next_obs_probs = {}
        for o in self.observations:
            next_obs_probs[o] = sum(next_state_probs[s] * self.emit_prob.get(s, {}).get(o, 0.0) for s in self.states)

        predicted_obs = max(next_obs_probs, key=next_obs_probs.get)

        return predicted_hidden_state, predicted_obs


class SnakesHMM(HiddenMarkovModel):
    def __init__(self):
        states = ["Lucky", "Normal", "Unlucky"]
        observations = ["roll_low", "roll_high", "snake_hit", "ladder_hit", "normal_move"]
        
        start_prob = {"Lucky": 0.2, "Normal": 0.6, "Unlucky": 0.2}
        
        # Transition probabilities
        trans_prob = {
            "Lucky": {"Lucky": 0.6, "Normal": 0.3, "Unlucky": 0.1},
            "Normal": {"Lucky": 0.25, "Normal": 0.5, "Unlucky": 0.25},
            "Unlucky": {"Lucky": 0.1, "Normal": 0.3, "Unlucky": 0.6}
        }
        
        # Emission probabilities
        emit_prob = {
            "Lucky": {"roll_low": 0.1, "roll_high": 0.5, "snake_hit": 0.05, "ladder_hit": 0.25, "normal_move": 0.1},
            "Normal": {"roll_low": 0.3, "roll_high": 0.3, "snake_hit": 0.05, "ladder_hit": 0.05, "normal_move": 0.3},
            "Unlucky": {"roll_low": 0.5, "roll_high": 0.1, "snake_hit": 0.25, "ladder_hit": 0.05, "normal_move": 0.1}
        }
        
        super().__init__(states, observations, start_prob, trans_prob, emit_prob)


class Connect4HMM(HiddenMarkovModel):
    def __init__(self):
        states = ["Offensive", "Defensive", "Neutral"]
        observations = ["column_center", "column_edge", "block_move", "attack_move"]
        
        start_prob = {"Offensive": 0.3, "Defensive": 0.2, "Neutral": 0.5}
        
        trans_prob = {
            "Offensive": {"Offensive": 0.6, "Defensive": 0.25, "Neutral": 0.15},
            "Defensive": {"Offensive": 0.2, "Defensive": 0.6, "Neutral": 0.2},
            "Neutral": {"Offensive": 0.3, "Defensive": 0.3, "Neutral": 0.4}
        }
        
        emit_prob = {
            "Offensive": {"column_center": 0.35, "column_edge": 0.05, "block_move": 0.1, "attack_move": 0.5},
            "Defensive": {"column_center": 0.2, "column_edge": 0.1, "block_move": 0.6, "attack_move": 0.1},
            "Neutral": {"column_center": 0.3, "column_edge": 0.3, "block_move": 0.2, "attack_move": 0.2}
        }
        
        super().__init__(states, observations, start_prob, trans_prob, emit_prob)


class QueensHMM(HiddenMarkovModel):
    def __init__(self):
        states = ["Open", "Constrained", "Critical"]
        observations = ["center_placement", "edge_placement", "attack_block"]
        
        start_prob = {"Open": 0.8, "Constrained": 0.2, "Critical": 0.0}
        
        trans_prob = {
            "Open": {"Open": 0.6, "Constrained": 0.35, "Critical": 0.05},
            "Constrained": {"Open": 0.1, "Constrained": 0.6, "Critical": 0.3},
            "Critical": {"Open": 0.0, "Constrained": 0.2, "Critical": 0.8}
        }
        
        emit_prob = {
            "Open": {"center_placement": 0.5, "edge_placement": 0.4, "attack_block": 0.1},
            "Constrained": {"center_placement": 0.3, "edge_placement": 0.3, "attack_block": 0.4},
            "Critical": {"center_placement": 0.1, "edge_placement": 0.1, "attack_block": 0.8}
        }
        
        super().__init__(states, observations, start_prob, trans_prob, emit_prob)


class ScrabbleHMM(HiddenMarkovModel):
    def __init__(self):
        states = ["HighScoring", "Balanced", "Conserving"]
        observations = ["play_long", "play_short", "play_swap", "play_skip"]
        
        start_prob = {"HighScoring": 0.2, "Balanced": 0.6, "Conserving": 0.2}
        
        trans_prob = {
            "HighScoring": {"HighScoring": 0.5, "Balanced": 0.4, "Conserving": 0.1},
            "Balanced": {"HighScoring": 0.25, "Balanced": 0.5, "Conserving": 0.25},
            "Conserving": {"HighScoring": 0.1, "Balanced": 0.4, "Conserving": 0.5}
        }
        
        emit_prob = {
            "HighScoring": {"play_long": 0.7, "play_short": 0.2, "play_swap": 0.05, "play_skip": 0.05},
            "Balanced": {"play_long": 0.3, "play_short": 0.5, "play_swap": 0.1, "play_skip": 0.1},
            "Conserving": {"play_long": 0.1, "play_short": 0.3, "play_swap": 0.3, "play_skip": 0.3}
        }
        
        super().__init__(states, observations, start_prob, trans_prob, emit_prob)
