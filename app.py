import os
from flask import Flask, render_template, jsonify, request
from game_logic.snakes_ladders import SnakesLaddersBoard
from game_logic.n_queens import NQueensSolver, QueensDuelGame
from game_logic.scrabble import ScrabbleEngine
from game_logic.connect_four import ConnectFourEngine
from game_logic.bayes import BayesWinProbabilityCalculator
from game_logic.hmm import SnakesHMM, Connect4HMM, QueensHMM, ScrabbleHMM

app = Flask(__name__)

# STATIC VIEWS
@app.route('/')
def index():
    return render_template('index.html')

@app.route('/snakes')
def snakes():
    return render_template('snakes.html')

@app.route('/queens')
def queens():
    return render_template('queens.html')

@app.route('/scrabble')
def scrabble():
    return render_template('scrabble.html')

@app.route('/connect')
@app.route('/connect4')
def connect4():
    return render_template('connect4.html')

@app.route('/result')
def result():
    winner = request.args.get('winner', 'No One')
    scores_str = request.args.get('scores', '') # Format: Name:Score,Name:Score
    scores_list = []
    if scores_str:
        parts = scores_str.split(',')
        for p in parts:
            if ':' in p:
                name, score = p.split(':', 1)
                scores_list.append({"name": name, "score": score})
                
    path = request.args.get('path', '')
    timer = request.args.get('timer', '')
    algo = request.args.get('algo', '')
    time_taken = request.args.get('time_taken', '')
    total_cost = request.args.get('total_cost', '')
    
    return render_template(
        'result.html', 
        winner=winner, 
        scores=scores_list,
        path=path,
        timer=timer,
        algo=algo,
        time_taken=time_taken,
        total_cost=total_cost
    )


# API ENDPOINTS: SNAKES & LADDERS
@app.route('/api/snakes/generate', methods=['POST'])
def snakes_generate():
    data = request.get_json() or {}
    grid_size = int(data.get('grid_size', 10))
    seed = int(data.get('seed', 42))
    
    board = SnakesLaddersBoard(grid_size=grid_size, seed=seed)
    return jsonify({
        "snakes": board.snakes,
        "ladders": board.ladders,
        "total_cells": board.total_cells,
        "variables": ["Player Positions"],
        "domains": [f"Integers 1 to {board.total_cells}"],
        "constraints": ["Snakes pull player down to tail", "Ladders push player up to top", "Exact landing on last cell to win", "Moves determined by 1-6 dice roll"]
    })

@app.route('/api/snakes/solve', methods=['POST'])
def snakes_solve():
    data = request.get_json() or {}
    grid_size = int(data.get('grid_size', 10))
    seed = int(data.get('seed', 42))
    start_cell = int(data.get('start', 1))
    algorithm = data.get('algorithm', 'BFS').upper()
    
    board = SnakesLaddersBoard(grid_size=grid_size, seed=seed)
    
    if algorithm == 'BFS':
        res = board.solve_bfs(start=start_cell)
    elif algorithm == 'DFS':
        res = board.solve_dfs(start=start_cell)
    elif algorithm == 'UCS':
        res = board.solve_ucs(start=start_cell)
    elif algorithm == 'ASTAR':
        res = board.solve_astar(start=start_cell)
    elif algorithm == 'GREEDY':
        res = board.solve_greedy(start=start_cell)
    elif algorithm == 'HMM':
        res = board.solve_hmm(start=start_cell)
    elif 'BAYES' in algorithm:
        res = board.solve_bayes_net(start=start_cell)
    else:
        res = board.solve_bfs(start=start_cell)
        
    return jsonify(res)


# API ENDPOINTS: N-QUEENS
@app.route('/api/queens/solve', methods=['POST'])
def queens_solve():
    data = request.get_json() or {}
    n = int(data.get('n', 8))
    algorithm = data.get('algorithm', 'Backtracking').replace(" ", "").lower()
    
    solver = NQueensSolver(n=n)
    
    if 'forward' in algorithm:
        res = solver.solve_forward_checking()
    elif 'conflict' in algorithm:
        res = solver.solve_min_conflicts()
    elif 'hmm' in algorithm:
        res = solver.solve_hmm()
    elif 'bayes' in algorithm:
        res = solver.solve_bayes_net()
    else:
        res = solver.solve_backtracking()
        
    # Standardize output naming
    res["variables"] = solver.variables
    res["domains"] = solver.domains
    res["constraints"] = solver.constraints
    return jsonify(res)

@app.route('/api/queens/duel/move', methods=['POST'])
def queens_duel_move():
    data = request.get_json() or {}
    n = int(data.get('n', 8))
    # queens_placed is a list of [row, col, player]
    queens_placed = data.get('queens_placed', [])
    difficulty = data.get('difficulty', 'medium')
    
    game = QueensDuelGame(n=n)
    for q in queens_placed:
        r, c, p = int(q[0]), int(q[1]), int(q[2])
        game.grid[r][c] = p
        game.queens_placed.append((r, c, p))
        
    move = game.get_ai_move(difficulty=difficulty)
    
    return jsonify({
        "move": move, # [row, col] or null
        "success": move is not None
    })


# API ENDPOINTS: SCRABBLE
@app.route('/api/scrabble/suggest', methods=['POST'])
def scrabble_suggest():
    data = request.get_json() or {}
    size = int(data.get('size', 15))
    grid = data.get('board', None) # 2D array of letters
    rack = data.get('rack', [])
    dynamic_words = data.get('dynamic_words', [])
    blank_coords = data.get('blank_coords', [])
    
    algorithm = data.get('algorithm', '').upper()
    engine = ScrabbleEngine(board_size=size, dynamic_words=dynamic_words)
    if grid:
        # Load board state
        for r in range(size):
            for c in range(size):
                engine.board[r][c] = grid[r][c].upper() if grid[r][c] else ''
                
    if algorithm == 'HMM':
        history = data.get('history', [])
        hmm = ScrabbleHMM()
        hidden_state, _ = hmm.predict_next(history)
        res = engine.find_all_suggestions_hmm(rack_letters=rack, blank_coords=blank_coords, hidden_state=hidden_state)
    elif 'BAYES' in algorithm:
        res = engine.find_all_suggestions_bayes_net(rack_letters=rack, blank_coords=blank_coords)
    else:
        res = engine.find_all_suggestions(rack_letters=rack, blank_coords=blank_coords)
    return jsonify(res)


# API ENDPOINTS: SCRABBLE VALIDATE
@app.route('/api/scrabble/validate', methods=['POST'])
def scrabble_validate():
    data = request.get_json() or {}
    size = int(data.get('size', 15))
    grid = data.get('board', None)
    word = data.get('word', '').upper()
    r = int(data.get('row', 0))
    c = int(data.get('col', 0))
    direction = data.get('direction', 'H').upper()
    rack = data.get('rack', [])
    dynamic_words = data.get('dynamic_words', [])
    blank_coords = data.get('blank_coords', [])
    
    engine = ScrabbleEngine(board_size=size, dynamic_words=dynamic_words)
    if grid:
        for row_i in range(size):
            for col_i in range(size):
                engine.board[row_i][col_i] = grid[row_i][col_i].upper() if grid[row_i][col_i] else ''
                
    is_valid, reason, fresh_indices = engine.validate_placement(word, r, c, direction, rack, allow_online=True)
    score = 0
    if is_valid:
        score = engine.calculate_placement_score(word, r, c, direction, fresh_indices, blank_coords=blank_coords)
        
    return jsonify({
        "is_valid": is_valid,
        "reason": reason,
        "score": score,
        "fresh_indices": list(fresh_indices)
    })


# API ENDPOINTS: CONNECT FOUR
@app.route('/api/connect4/move', methods=['POST'])
def connect4_move():
    data = request.get_json() or {}
    rows = int(data.get('rows', 6))
    cols = int(data.get('cols', 7))
    win_count = int(data.get('win_count', 4))
    num_players = int(data.get('num_players', 2))
    board_state = data.get('board', None) # 2D array: rows x cols
    player_id = int(data.get('player_id', 1))
    algorithm = data.get('algorithm', 'Alpha-Beta').replace(" ", "").lower()
    depth = int(data.get('depth', 4))
    
    engine = ConnectFourEngine(rows=rows, cols=cols, win_count=win_count, num_players=num_players)
    if board_state:
        for r in range(rows):
            for c in range(cols):
                engine.board[r][c] = int(board_state[r][c])
                
    if 'alpha' in algorithm:
        res = engine.solve_alpha_beta(depth=depth, player_id=player_id)
    elif 'hmm' in algorithm:
        history = data.get('history', [])
        hmm = Connect4HMM()
        hidden_state, _ = hmm.predict_next(history)
        res = engine.solve_hmm(depth=depth, player_id=player_id, hidden_state=hidden_state)
    elif 'bayes' in algorithm:
        res = engine.solve_bayes_net(depth=depth, player_id=player_id)
    else:
        res = engine.solve_minimax(depth=depth, player_id=player_id)
        
    res["variables"] = engine.variables
    res["domains"] = engine.domains
    res["constraints"] = engine.constraints
    return jsonify(res)


# API ENDPOINTS: BAYES & HMM PREDICTORS

@app.route('/api/snakes/predict', methods=['POST'])
def snakes_predict():
    data = request.get_json() or {}
    positions = data.get('positions', [])
    active_player_idx = int(data.get('active_player_idx', 0))
    history = data.get('history', [])
    total_cells = int(data.get('total_cells', 100))
    
    n = len(positions)
    priors = [1.0 / n] * n if n > 0 else [0.5, 0.5]
    likelihoods = BayesWinProbabilityCalculator.get_snakes_likelihoods(positions, total_cells)
    win_probs = BayesWinProbabilityCalculator.calculate_posteriors(priors, likelihoods)
    
    # Run HMM
    hmm = SnakesHMM()
    predicted_hidden_state, predicted_obs = hmm.predict_next(history)
    
    obs_meanings = {
        "roll_low": "a low roll (1-3)",
        "roll_high": "a high roll (4-6)",
        "snake_hit": "encountering a snake bite obstacle",
        "ladder_hit": "a lucky ladder climb boost",
        "normal_move": "a standard move step progress"
    }
    pred_meaning = obs_meanings.get(predicted_obs, "a normal progress move")
    prediction_text = f"Player momentum is '{predicted_hidden_state}'. HMM predicts next step will be {pred_meaning}."

    return jsonify({
        "win_probabilities": win_probs,
        "prediction": prediction_text
    })


@app.route('/api/connect4/predict', methods=['POST'])
def connect4_predict():
    data = request.get_json() or {}
    board_state = data.get('board', None)
    rows = int(data.get('rows', 6))
    cols = int(data.get('cols', 7))
    win_count = int(data.get('win_count', 4))
    num_players = int(data.get('num_players', 2))
    history = data.get('history', [])
    
    engine = ConnectFourEngine(rows=rows, cols=cols, win_count=win_count, num_players=num_players)
    if board_state:
        for r in range(rows):
            for c in range(cols):
                engine.board[r][c] = int(board_state[r][c])
                
    scores = []
    for p_id in range(1, num_players + 1):
        scores.append(engine.evaluate_board(p_id))
        
    priors = [1.0 / num_players] * num_players
    likelihoods = BayesWinProbabilityCalculator.get_connect4_likelihoods(scores)
    win_probs = BayesWinProbabilityCalculator.calculate_posteriors(priors, likelihoods)
    
    hmm = Connect4HMM()
    predicted_hidden_state, predicted_obs = hmm.predict_next(history)
    
    obs_meanings = {
        "column_center": "dropping a token in the central column area",
        "column_edge": "dropping a token in the outer columns",
        "block_move": "a defensive blocking move",
        "attack_move": "an offensive align-building move"
    }
    pred_meaning = obs_meanings.get(predicted_obs, "a standard drop choice")
    prediction_text = f"Player style is '{predicted_hidden_state}'. HMM predicts next step will be {pred_meaning}."
    
    return jsonify({
        "win_probabilities": win_probs,
        "prediction": prediction_text
    })


@app.route('/api/queens/predict', methods=['POST'])
def queens_predict():
    data = request.get_json() or {}
    queens_placed = data.get('queens_placed', [])
    n = int(data.get('n', 8))
    num_players = int(data.get('num_players', 2))
    history = data.get('history', [])
    
    queens_placed_counts = [0] * num_players
    for q in queens_placed:
        p_idx = int(q[2]) - 1
        if 0 <= p_idx < num_players:
            queens_placed_counts[p_idx] += 1
            
    game = QueensDuelGame(n=n)
    for q in queens_placed:
        r, c, p = int(q[0]), int(q[1]), int(q[2])
        game.grid[r][c] = p
        game.queens_placed.append((r, c, p))
        
    valid_moves_count = len(game.get_valid_moves())
    valid_moves_counts = [valid_moves_count] * num_players
    
    priors = [1.0 / num_players] * num_players
    likelihoods = BayesWinProbabilityCalculator.get_queens_likelihoods(queens_placed_counts, valid_moves_counts, n)
    win_probs = BayesWinProbabilityCalculator.calculate_posteriors(priors, likelihoods)
    
    hmm = QueensHMM()
    predicted_hidden_state, predicted_obs = hmm.predict_next(history)
    
    obs_meanings = {
        "center_placement": "placing a queen in the central board area",
        "edge_placement": "placing a queen along the outer borders",
        "attack_block": "a restricting placement to limit opponent safe cells"
    }
    pred_meaning = obs_meanings.get(predicted_obs, "a standard chess-square placement")
    prediction_text = f"Board state is '{predicted_hidden_state}'. HMM predicts next step will be {pred_meaning}."
    
    return jsonify({
        "win_probabilities": win_probs,
        "prediction": prediction_text
    })


@app.route('/api/scrabble/predict', methods=['POST'])
def scrabble_predict():
    data = request.get_json() or {}
    scores = data.get('scores', [])
    history = data.get('history', [])
    
    num_players = len(scores)
    priors = [1.0 / num_players] * num_players if num_players > 0 else [0.5, 0.5]
    likelihoods = BayesWinProbabilityCalculator.get_scrabble_likelihoods(scores)
    win_probs = BayesWinProbabilityCalculator.calculate_posteriors(priors, likelihoods)
    
    hmm = ScrabbleHMM()
    predicted_hidden_state, predicted_obs = hmm.predict_next(history)
    
    obs_meanings = {
        "play_long": "playing a long word (5+ letters) for high points",
        "play_short": "playing a quick short word to secure placement",
        "play_swap": "swapping tiles to refresh the rack selection",
        "play_skip": "skipping the turn to search for better placements"
    }
    pred_meaning = obs_meanings.get(predicted_obs, "a tile board play")
    prediction_text = f"Player strategy is '{predicted_hidden_state}'. HMM predicts next step will be {pred_meaning}."
    
    return jsonify({
        "win_probabilities": win_probs,
        "prediction": prediction_text
    })


if __name__ == '__main__':
    # Run on localhost
    app.run(debug=True, port=5000)
