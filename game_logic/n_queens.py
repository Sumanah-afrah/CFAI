import time
import random

class NQueensSolver:
    def __init__(self, n=8):
        self.n = n
        self.variables = [f"Q{i}" for i in range(n)]
        self.domains = {f"Q{i}": list(range(n)) for i in range(n)}
        self.constraints = [
            "No two queens in the same row",
            "No two queens in the same column",
            "No two queens in the same diagonal"
        ]

    def is_safe(self, board, row, col):
        """
        board: list of length N where board[c] = row, representing queen placement.
        Checks if placing a queen in (row, col) is safe from columns 0 to col-1.
        """
        for prev_col in range(col):
            prev_row = board[prev_col]
            if prev_row == row or abs(prev_row - row) == abs(prev_col - col):
                return False
        return True

    def solve_backtracking(self):
        """
        Classic DFS Backtracking
        """
        start_time = time.perf_counter()
        board = [-1] * self.n
        nodes_expanded = 0
        explored_states = [] # List of intermediate board assignments for animation
        solutions = []

        def backtrack(col):
            nonlocal nodes_expanded
            if col == self.n:
                solutions.append(list(board))
                return True

            for row in range(self.n):
                nodes_expanded += 1
                board[col] = row
                # Save state for animation (copy current state)
                explored_states.append(list(board))
                
                if self.is_safe(board, row, col):
                    if backtrack(col + 1):
                        return True
                        
                board[col] = -1 # backtrack
            return False

        backtrack(0)
        exec_time = (time.perf_counter() - start_time) * 1000.0
        
        return {
            "solution": solutions[0] if solutions else [],
            "explored_states": explored_states,
            "nodes_expanded": nodes_expanded,
            "execution_time_ms": exec_time,
            "success": len(solutions) > 0,
            "algorithm": "Backtracking"
        }

    def solve_forward_checking(self):
        """
        Backtracking with Forward Checking
        """
        start_time = time.perf_counter()
        board = [-1] * self.n
        nodes_expanded = 0
        explored_states = []
        solutions = []

        # Initialize domains for each column
        domains = [list(range(self.n)) for _ in range(self.n)]

        def backtrack(col, current_domains):
            nonlocal nodes_expanded
            if col == self.n:
                solutions.append(list(board))
                return True

            # Try rows available in the current column's domain
            for row in current_domains[col]:
                nodes_expanded += 1
                board[col] = row
                explored_states.append(list(board))

                # Forward check: prune domains of future columns
                next_domains = [list(d) for d in current_domains]
                domain_empty = False

                for next_col in range(col + 1, self.n):
                    # Remove conflicting rows
                    next_domains[next_col] = [
                        r for r in next_domains[next_col]
                        if r != row and abs(r - row) != abs(next_col - col)
                    ]
                    # If any future column has an empty domain, we fail early
                    if not next_domains[next_col]:
                        domain_empty = True
                        break

                if not domain_empty:
                    if backtrack(col + 1, next_domains):
                        return True

                board[col] = -1 # backtrack
            return False

        backtrack(0, domains)
        exec_time = (time.perf_counter() - start_time) * 1000.0

        return {
            "solution": solutions[0] if solutions else [],
            "explored_states": explored_states,
            "nodes_expanded": nodes_expanded,
            "execution_time_ms": exec_time,
            "success": len(solutions) > 0,
            "algorithm": "Forward Checking"
        }

    def solve_min_conflicts(self, max_steps=1000):
        """
        Local Search Min-Conflicts
        """
        start_time = time.perf_counter()
        # Initialize randomly: one queen per column
        board = [random.randint(0, self.n - 1) for _ in range(self.n)]
        nodes_expanded = 0
        explored_states = [list(board)]
        success = False

        def get_conflicts(col, row, current_board):
            # Count conflicts if queen in col was at row
            conflicts = 0
            for c in range(self.n):
                if c == col:
                    continue
                r = current_board[c]
                if r == row or abs(r - row) == abs(c - col):
                    conflicts += 1
            return conflicts

        for step in range(max_steps):
            nodes_expanded += 1
            # Find all columns with conflicts
            conflicted_cols = []
            for col in range(self.n):
                if get_conflicts(col, board[col], board) > 0:
                    conflicted_cols.append(col)

            if not conflicted_cols:
                success = True
                break

            # Choose a random conflicted column
            col = random.choice(conflicted_cols)
            
            # Find the row(s) with minimal conflicts for this column
            min_conflicts = self.n
            best_rows = []
            for row in range(self.n):
                c_count = get_conflicts(col, row, board)
                if c_count < min_conflicts:
                    min_conflicts = c_count
                    best_rows = [row]
                elif c_count == min_conflicts:
                    best_rows.append(row)

            # Move queen to a randomly selected row from best_rows
            new_row = random.choice(best_rows)
            board[col] = new_row
            explored_states.append(list(board))

        exec_time = (time.perf_counter() - start_time) * 1000.0

        return {
            "solution": board if success else [],
            "explored_states": explored_states,
            "nodes_expanded": nodes_expanded,
            "execution_time_ms": exec_time,
            "success": success,
            "algorithm": "Min-Conflicts Local Search",
            "steps": len(explored_states) - 1
        }

    def solve_hmm(self):
        """
        HMM-guided backtracking.
        Congestion state transitions: Open -> Constrained -> Critical based on queens placed.
        Emission probabilities favor rows that have the least conflicts.
        """
        start_time = time.perf_counter()
        board = [-1] * self.n
        nodes_expanded = 0
        explored_states = []
        solutions = []

        def backtrack(col):
            nonlocal nodes_expanded
            if col == self.n:
                solutions.append(list(board))
                return True

            queens_placed = col
            fill_ratio = queens_placed / float(self.n)
            if fill_ratio < 0.3:
                state = "Open"
            elif fill_ratio < 0.7:
                state = "Constrained"
            else:
                state = "Critical"

            row_candidates = list(range(self.n))
            if state == "Critical":
                def conflicts(r):
                    c_count = 0
                    for prev_col in range(col):
                        prev_row = board[prev_col]
                        if prev_row == r or abs(prev_row - r) == abs(prev_col - col):
                            c_count += 1
                    return c_count
                row_candidates.sort(key=conflicts)
            elif state == "Constrained":
                center = self.n // 2
                row_candidates.sort(key=lambda r: abs(r - center))
            else:
                random.shuffle(row_candidates)

            for row in row_candidates:
                nodes_expanded += 1
                board[col] = row
                explored_states.append(list(board))

                if self.is_safe(board, row, col):
                    if backtrack(col + 1):
                        return True

                board[col] = -1
            return False

        backtrack(0)
        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "solution": solutions[0] if solutions else [],
            "explored_states": explored_states,
            "nodes_expanded": nodes_expanded,
            "execution_time_ms": exec_time,
            "success": len(solutions) > 0,
            "algorithm": "Hidden Markov Model Solver"
        }

    def solve_bayes_net(self):
        """
        Bayesian Network solver.
        Models row selection probabilities as a belief network over columns.
        Uses exact inference (variable elimination/greedy heuristic) to place queens
        minimizing joint conflict probability.
        """
        import math
        start_time = time.perf_counter()
        board = [-1] * self.n
        nodes_expanded = 0
        explored_states = []
        solutions = []

        def backtrack(col):
            nonlocal nodes_expanded
            if col == self.n:
                solutions.append(list(board))
                return True

            row_probs = []
            for row in range(self.n):
                conflicts = 0
                for prev_col in range(col):
                    prev_row = board[prev_col]
                    if prev_row == row or abs(prev_row - row) == abs(prev_col - col):
                        conflicts += 1
                
                likelihood = math.exp(-conflicts)
                row_probs.append((likelihood, row))

            row_probs.sort(key=lambda x: x[0], reverse=True)
            row_candidates = [r for _, r in row_probs]

            for row in row_candidates:
                nodes_expanded += 1
                board[col] = row
                explored_states.append(list(board))

                if self.is_safe(board, row, col):
                    if backtrack(col + 1):
                        return True

                board[col] = -1
            return False

        backtrack(0)
        exec_time = (time.perf_counter() - start_time) * 1000.0
        return {
            "solution": solutions[0] if solutions else [],
            "explored_states": explored_states,
            "nodes_expanded": nodes_expanded,
            "execution_time_ms": exec_time,
            "success": len(solutions) > 0,
            "algorithm": "Bayesian Network Solver"
        }


class QueensDuelGame:
    """
    Board game rules: players take turns placing queens on safe cells.
    Safe cell: not under attack by any queen currently on board.
    Loss condition: player cannot place any queen on their turn.
    """
    def __init__(self, n=8):
        self.n = n
        # Board representation: 0 for empty, player number (1, 2, ...) for placed queen
        self.grid = [[0] * n for _ in range(n)]
        self.queens_placed = [] # List of (row, col, player)

    def is_under_attack(self, row, col):
        for q_row, q_col, _ in self.queens_placed:
            if q_row == row or q_col == col or abs(q_row - row) == abs(q_col - col):
                return True
        return False

    def get_valid_moves(self):
        moves = []
        for r in range(self.n):
            for c in range(self.n):
                if self.grid[r][c] == 0 and not self.is_under_attack(r, c):
                    moves.append((r, c))
        return moves

    def place_queen(self, row, col, player):
        if self.grid[row][col] != 0:
            return False
        if self.is_under_attack(row, col):
            return False
        self.grid[row][col] = player
        self.queens_placed.append((row, col, player))
        return True

    def reset(self):
        self.grid = [[0] * self.n for _ in range(self.n)]
        self.queens_placed = []

    def get_ai_move(self, difficulty="medium"):
        valid_moves = self.get_valid_moves()
        if not valid_moves:
            return None

        if difficulty == "easy":
            return random.choice(valid_moves)

        # Medium / Hard AI uses CSP heuristics:
        # Choose a move that blocks the opponent or leaves us the most future moves.
        # "Min-Conflicts" or "Most Constraining Move" style:
        # Evaluate each candidate move by placing it, counting how many future safe cells remain.
        # An aggressive AI wants to minimize remaining safe cells for others.
        # A defensive/safe AI wants to select a cell that attacks the least number of cells to keep the board open, or attacks the most.
        # Let's make the AI highly aggressive: select the move that attacks/blocks the most empty safe cells, leaving the opponent with the fewest moves!
        best_move = None
        min_remaining_moves = float('inf')

        # Shuffle to add variety in identical evaluations
        random.shuffle(valid_moves)

        for r, c in valid_moves:
            # Simulate placement
            self.queens_placed.append((r, c, 99)) # Temp player
            remaining_after = len(self.get_valid_moves())
            self.queens_placed.pop() # Backtrack

            if remaining_after < min_remaining_moves:
                min_remaining_moves = remaining_after
                best_move = (r, c)

        return best_move if best_move else random.choice(valid_moves)
