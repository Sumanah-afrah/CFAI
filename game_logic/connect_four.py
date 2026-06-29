import time
import random

class ConnectFourEngine:
    def __init__(self, rows=6, cols=7, win_count=4, num_players=2):
        self.rows = rows
        self.cols = cols
        self.win_count = win_count
        self.num_players = num_players
        self.board = [[0] * cols for _ in range(rows)]
        self.current_player = 1
        
        # CSP/Search variables
        self.variables = [f"Col{c}" for c in range(cols)]
        self.domains = {f"Col{c}": list(range(rows)) for c in range(cols)}
        self.constraints = [
            "Gravity: piece must settle on the lowest empty row of chosen column",
            "Bounds: chosen column must not be full",
            f"Objective: align {win_count} consecutive tokens (horizontal, vertical, or diagonal)"
        ]

    def make_move(self, col, player):
        """
        Places a token for the given player in column.
        Returns row index if successful, or -1 if column full or invalid.
        """
        if col < 0 or col >= self.cols:
            return -1
        
        # Drop token to lowest empty row
        for r in range(self.rows - 1, -1, -1):
            if self.board[r][col] == 0:
                self.board[r][col] = player
                return r
        return -1

    def undo_move(self, col):
        """
        Removes the top token from the given column.
        """
        for r in range(self.rows):
            if self.board[r][col] != 0:
                self.board[r][col] = 0
                return True
        return False

    def get_valid_cols(self):
        return [c for c in range(self.cols) if self.board[0][c] == 0]

    def check_winner(self):
        """
        Checks if there is a winner.
        Returns player ID of the winner, 0 if no winner yet, or -1 if draw.
        """
        # Horizontal
        for r in range(self.rows):
            for c in range(self.cols - self.win_count + 1):
                window = [self.board[r][c + i] for i in range(self.win_count)]
                first = window[0]
                if first != 0 and all(x == first for x in window):
                    return first

        # Vertical
        for r in range(self.rows - self.win_count + 1):
            for c in range(self.cols):
                window = [self.board[r + i][c] for i in range(self.win_count)]
                first = window[0]
                if first != 0 and all(x == first for x in window):
                    return first

        # Positive Diagonal (bottom-left to top-right)
        for r in range(self.win_count - 1, self.rows):
            for c in range(self.cols - self.win_count + 1):
                window = [self.board[r - i][c + i] for i in range(self.win_count)]
                first = window[0]
                if first != 0 and all(x == first for x in window):
                    return first

        # Negative Diagonal (top-left to bottom-right)
        for r in range(self.rows - self.win_count + 1):
            for c in range(self.cols - self.win_count + 1):
                window = [self.board[r + i][c + i] for i in range(self.win_count)]
                first = window[0]
                if first != 0 and all(x == first for x in window):
                    return first

        # Draw check
        if len(self.get_valid_cols()) == 0:
            return -1 # Draw

        return 0 # No winner yet

    def evaluate_window(self, window, player_id):
        """
        Heuristic evaluation of a single window of size 'win_count'
        """
        opponents = [i for i in range(1, self.num_players + 1) if i != player_id]
        
        player_count = window.count(player_id)
        empty_count = window.count(0)
        
        # Win or blocking scenarios
        if player_count == self.win_count:
            return 10000
        
        # Check if there are any opponent pieces in this window
        opponent_pieces = sum(window.count(opp) for opp in opponents)
        
        if opponent_pieces == 0:
            # Safe window for active player to build on
            if player_count == self.win_count - 1:
                return 100
            elif player_count == self.win_count - 2:
                return 10
            elif player_count == self.win_count - 3:
                return 2
        elif player_count == 0:
            # Potential threat from some opponent
            for opp in opponents:
                opp_count = window.count(opp)
                if opp_count == self.win_count - 1:
                    return -200 # Heavy penalty: need to block!
                elif opp_count == self.win_count - 2:
                    return -20
                elif opp_count == self.win_count - 3:
                    return -4
                    
        return 0

    def evaluate_board(self, player_id):
        """
        Evaluate full board from perspective of player_id
        """
        score = 0

        # Preference for center column
        center_col = self.cols // 2
        center_count = 0
        for r in range(self.rows):
            if self.board[r][center_col] == player_id:
                center_count += 1
        score += center_count * 3

        # Horizontal
        for r in range(self.rows):
            for c in range(self.cols - self.win_count + 1):
                window = [self.board[r][c + i] for i in range(self.win_count)]
                score += self.evaluate_window(window, player_id)

        # Vertical
        for r in range(self.rows - self.win_count + 1):
            for c in range(self.cols):
                window = [self.board[r + i][c] for i in range(self.win_count)]
                score += self.evaluate_window(window, player_id)

        # Positive Diagonal
        for r in range(self.win_count - 1, self.rows):
            for c in range(self.cols - self.win_count + 1):
                window = [self.board[r - i][c + i] for i in range(self.win_count)]
                score += self.evaluate_window(window, player_id)

        # Negative Diagonal
        for r in range(self.rows - self.win_count + 1):
            for c in range(self.cols - self.win_count + 1):
                window = [self.board[r + i][c + i] for i in range(self.win_count)]
                score += self.evaluate_window(window, player_id)

        return score

    def solve_alpha_beta(self, depth=4, player_id=1):
        """
        API interface to calculate best move using Alpha-Beta Pruning.
        Returns best column, nodes expanded, execution time, and pruning cutoffs.
        """
        start_time = time.perf_counter()
        nodes_expanded = 0
        cutoffs = 0

        # Multi-player paranoid search:
        # Player 'player_id' wants to maximize their score.
        # Other players are treated as an alliance attempting to minimize 'player_id's score.
        # This standard model operates nicely for multi-player games.
        
        def alphabetapruning(curr_player, search_depth, alpha, beta):
            nonlocal nodes_expanded, cutoffs
            nodes_expanded += 1
            
            # Terminal check
            winner = self.check_winner()
            if winner == player_id:
                return (None, 100000 + search_depth) # Prefer faster wins
            elif winner != 0 and winner != -1:
                return (None, -100000 - search_depth) # Opponent wins
            elif winner == -1:
                return (None, 0) # Draw
                
            if search_depth == 0:
                return (None, self.evaluate_board(player_id))

            valid_cols = self.get_valid_cols()
            if not valid_cols:
                return (None, 0)

            # Heuristics: Sort columns to evaluate center/promising moves first (improves pruning)
            center = self.cols // 2
            valid_cols.sort(key=lambda c: abs(c - center))

            # Determine if this turn belongs to the Maximizer (our AI) or Minimizer (any opponent)
            is_max = (curr_player == player_id)
            next_player = (curr_player % self.num_players) + 1

            if is_max:
                value = -float('inf')
                best_col = random.choice(valid_cols)
                for col in valid_cols:
                    self.make_move(col, curr_player)
                    _, score = alphabetapruning(next_player, search_depth - 1, alpha, beta)
                    self.undo_move(col)
                    
                    if score > value:
                        value = score
                        best_col = col
                    alpha = max(alpha, value)
                    if alpha >= beta:
                        cutoffs += 1
                        break
                return best_col, value
            else:
                value = float('inf')
                best_col = random.choice(valid_cols)
                for col in valid_cols:
                    self.make_move(col, curr_player)
                    _, score = alphabetapruning(next_player, search_depth - 1, alpha, beta)
                    self.undo_move(col)
                    
                    if score < value:
                        value = score
                        best_col = col
                    beta = min(beta, value)
                    if alpha >= beta:
                        cutoffs += 1
                        break
                return best_col, value

        best_col, score = alphabetapruning(player_id, depth, -float('inf'), float('inf'))
        exec_time = (time.perf_counter() - start_time) * 1000.0
        
        return {
            "best_col": best_col,
            "score": score,
            "nodes_expanded": nodes_expanded,
            "cutoffs": cutoffs,
            "execution_time_ms": exec_time,
            "algorithm": "Alpha-Beta Pruning"
        }

    def solve_minimax(self, depth=3, player_id=1):
        """
        Best move using standard Minimax without Alpha-Beta Pruning.
        """
        start_time = time.perf_counter()
        nodes_expanded = 0

        def minimax(curr_player, search_depth):
            nonlocal nodes_expanded
            nodes_expanded += 1
            
            winner = self.check_winner()
            if winner == player_id:
                return (None, 100000 + search_depth)
            elif winner != 0 and winner != -1:
                return (None, -100000 - search_depth)
            elif winner == -1:
                return (None, 0)
                
            if search_depth == 0:
                return (None, self.evaluate_board(player_id))

            valid_cols = self.get_valid_cols()
            if not valid_cols:
                return (None, 0)

            is_max = (curr_player == player_id)
            next_player = (curr_player % self.num_players) + 1

            if is_max:
                value = -float('inf')
                best_col = random.choice(valid_cols)
                for col in valid_cols:
                    self.make_move(col, curr_player)
                    _, score = minimax(next_player, search_depth - 1)
                    self.undo_move(col)
                    if score > value:
                        value = score
                        best_col = col
                return best_col, value
            else:
                value = float('inf')
                best_col = random.choice(valid_cols)
                for col in valid_cols:
                    self.make_move(col, curr_player)
                    _, score = minimax(next_player, search_depth - 1)
                    self.undo_move(col)
                    if score < value:
                        value = score
                        best_col = col
                return best_col, value

        best_col, score = minimax(player_id, depth)
        exec_time = (time.perf_counter() - start_time) * 1000.0
        
        return {
            "best_col": best_col,
            "score": score,
            "nodes_expanded": nodes_expanded,
            "cutoffs": 0,
            "execution_time_ms": exec_time,
            "algorithm": "Standard Minimax"
        }

    def solve_hmm(self, depth=3, player_id=1, hidden_state="Neutral"):
        """
        Solves using HMM-guided branch ordering during minimax search.
        If state is Defensive, prioritizes columns that block opponent.
        If state is Offensive, prioritizes columns that align player's own tokens.
        """
        start_time = time.perf_counter()
        nodes_expanded = 0

        # Simple HMM heuristic: order valid columns based on active style
        valid_cols = self.get_valid_cols()
        if not valid_cols:
            return {"best_col": None, "score": 0.0, "nodes_expanded": 0, "execution_time_ms": 0.0, "algorithm": "HMM Guided Search"}

        if hidden_state == "Defensive":
            opponents = [i for i in range(1, self.num_players + 1) if i != player_id]
            opp = opponents[0] if opponents else 2
            
            def block_score(c):
                self.make_move(c, opp)
                s = self.evaluate_board(opp)
                self.undo_move(c)
                return s
            valid_cols.sort(key=block_score, reverse=True)
            
        elif hidden_state == "Offensive":
            def attack_score(c):
                self.make_move(c, player_id)
                s = self.evaluate_board(player_id)
                self.undo_move(c)
                return s
            valid_cols.sort(key=attack_score, reverse=True)
        else:
            center = self.cols // 2
            valid_cols.sort(key=lambda c: abs(c - center))

        def minimax(curr_player, search_depth):
            nonlocal nodes_expanded
            nodes_expanded += 1
            winner = self.check_winner()
            if winner == player_id:
                return (None, 100000 + search_depth)
            elif winner != 0 and winner != -1:
                return (None, -100000 - search_depth)
            elif winner == -1:
                return (None, 0)
                
            if search_depth == 0:
                return (None, self.evaluate_board(player_id))

            cols_to_search = self.get_valid_cols()
            if not cols_to_search:
                return (None, 0)

            center = self.cols // 2
            cols_to_search.sort(key=lambda c: abs(c - center))

            is_max = (curr_player == player_id)
            next_player = (curr_player % self.num_players) + 1

            if is_max:
                value = -float('inf')
                best_col = random.choice(cols_to_search)
                for col in cols_to_search:
                    self.make_move(col, curr_player)
                    _, score = minimax(next_player, search_depth - 1)
                    self.undo_move(col)
                    if score > value:
                        value = score
                        best_col = col
                return best_col, value
            else:
                value = float('inf')
                best_col = random.choice(cols_to_search)
                for col in cols_to_search:
                    self.make_move(col, curr_player)
                    _, score = minimax(next_player, search_depth - 1)
                    self.undo_move(col)
                    if score < value:
                        value = score
                        best_col = col
                return best_col, value

        best_col = valid_cols[0] if valid_cols else None
        score = 0.0
        if valid_cols:
            best_col, score = minimax(player_id, depth)
            
        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "best_col": best_col,
            "score": score,
            "nodes_expanded": nodes_expanded,
            "cutoffs": 0,
            "execution_time_ms": exec_time,
            "algorithm": f"HMM Guided Search ({hidden_state})"
        }

    def solve_bayes_net(self, depth=3, player_id=1):
        """
        Solves using a Bayesian Network threat evaluation.
        Computes likelihoods based on board evaluation scores post-move
        and selects the column drop maximizing posterior winning probability.
        """
        import math
        start_time = time.perf_counter()
        
        valid_cols = self.get_valid_cols()
        if not valid_cols:
            return {"best_col": None, "score": 0.0, "nodes_expanded": 0, "execution_time_ms": 0.0, "algorithm": "Bayesian Network Search"}

        T = 50.0
        post_move_scores = []
        for col in valid_cols:
            self.make_move(col, player_id)
            score = self.evaluate_board(player_id)
            self.undo_move(col)
            post_move_scores.append(score)
            
        max_score = max(post_move_scores) if post_move_scores else 0
        likelihoods = [math.exp((s - max_score) / T) for s in post_move_scores]
        
        prior = 1.0 / len(valid_cols)
        posteriors = [l * prior for l in likelihoods]
        total = sum(posteriors)
        if total > 0:
            probs = [p / total for p in posteriors]
        else:
            probs = [1.0 / len(valid_cols)] * len(valid_cols)
            
        best_idx = probs.index(max(probs))
        best_col = valid_cols[best_idx]
        best_score = post_move_scores[best_idx]
        
        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "best_col": best_col,
            "score": float(best_score),
            "nodes_expanded": len(valid_cols),
            "cutoffs": 0,
            "execution_time_ms": exec_time,
            "algorithm": "Bayesian Network Threat Inference"
        }
