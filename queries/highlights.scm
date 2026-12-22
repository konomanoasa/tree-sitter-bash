[
  (literal
    !fragment) @string
  (literal
    fragment: (lexeme_fragment) @string)
  (pattern_star_source
    !fragment) @string
  (pattern_star_source
    fragment: (lexeme_fragment) @string)
  (pattern_question_source
    !fragment) @string
  (pattern_question_source
    fragment: (lexeme_fragment) @string)
  (pattern_bracket_character_source
    !fragment) @string
  (pattern_bracket_character_source
    fragment: (lexeme_fragment) @string)
  (pattern_bracket_hyphen_source
    !fragment) @string
  (pattern_bracket_hyphen_source
    fragment: (lexeme_fragment) @string)
  (pattern_bracket_range_operator_source
    !fragment) @string
  (pattern_bracket_range_operator_source
    fragment: (lexeme_fragment) @string)
  (pattern_bracket_negation_source
    !fragment) @string
  (pattern_bracket_negation_source
    fragment: (lexeme_fragment) @string)
  (pattern_character_class_content_source
    !fragment) @string
  (pattern_character_class_content_source
    fragment: (lexeme_fragment) @string)
  (pattern_collating_symbol_character_source
    !fragment) @string
  (pattern_collating_symbol_character_source
    fragment: (lexeme_fragment) @string)
  (pattern_equivalence_class_character_source
    !fragment) @string
  (pattern_equivalence_class_character_source
    fragment: (lexeme_fragment) @string)
  (single_quote_content
    !fragment) @string
  (single_quote_content
    fragment: (lexeme_fragment) @string)
  (double_quote_text
    !fragment) @string
  (double_quote_text
    fragment: (lexeme_fragment) @string)
  (dollar_single_quote_text
    !fragment) @string
  (dollar_single_quote_text
    fragment: (lexeme_fragment) @string)
  (unexpanded_parameter_text
    !fragment) @string
  (unexpanded_parameter_text
    fragment: (lexeme_fragment) @string)
  (unexpanded_backquote_text
    !fragment) @string
  (unexpanded_backquote_text
    fragment: (lexeme_fragment) @string)
  (here_document_text
    !fragment) @string
  (here_document_text
    fragment: (lexeme_fragment) @string)
  (quoted_here_document_text
    !fragment) @string
  (quoted_here_document_text
    fragment: (lexeme_fragment) @string)
]

(pattern_bracket_source
  [
    "[" @string
    "]" @string
  ])

(pattern_character_class_source
  [
    "[" @string
    ":" @string
    "]" @string
  ])

(pattern_collating_symbol_source
  [
    "[" @string
    "." @string
    "]" @string
  ])

(pattern_equivalence_class_source
  [
    "[" @string
    "=" @string
    "]" @string
  ])

[
  (escaped_character
    !fragment) @string.escape
  (escaped_character
    fragment: (lexeme_fragment) @string.escape)
  (double_quote_escape
    !fragment) @string.escape
  (double_quote_escape
    fragment: (lexeme_fragment) @string.escape)
  (escape_introducer) @string.escape
  (escape_argument
    !fragment) @string.escape
  (escape_argument
    fragment: (lexeme_fragment) @string.escape)
  (dollar_single_quote_escape
    !opening
    !argument
    !fragment) @string.escape
  (dollar_single_quote_escape
    opening: "{" @string.escape)
  (dollar_single_quote_escape
    closing: "}" @string.escape)
  (dollar_single_quote_escape
    fragment: (lexeme_fragment) @string.escape)
  (here_document_escape
    !fragment) @string.escape
  (here_document_escape
    fragment: (lexeme_fragment) @string.escape)
]

[
  (comment
    "#" @comment)
  (comment_text
    !fragment) @comment
  (comment_text
    fragment: (lexeme_fragment) @comment)
]

[
  (arithmetic_number
    !prefix
    !fragment) @number
  (arithmetic_number
    [
      (base_prefix
        !fragment)
      (number_digits
        !fragment)
    ] @number)
  (arithmetic_number
    [
      (base_prefix
        fragment: (lexeme_fragment) @number)
      (number_digits
        fragment: (lexeme_fragment) @number)
    ])
  (arithmetic_number
    fragment: (lexeme_fragment) @number)
  (io_number
    !fragment) @number
  (io_number
    fragment: (lexeme_fragment) @number)
]

[
  (arithmetic_variable
    !fragment) @variable
  (arithmetic_variable
    fragment: (lexeme_fragment) @variable)
]

(assignment_word
  name: [
    (variable_name
      !fragment) @variable
    (variable_name
      fragment: (lexeme_fragment) @variable)
  ])

(io_variable
  name: [
    (variable_name
      !fragment) @variable
    (variable_name
      fragment: (lexeme_fragment) @variable)
  ])

(array_reference
  name: [
    (variable_name
      !fragment) @variable
    (variable_name
      fragment: (lexeme_fragment) @variable)
  ])

(parameter_expansion
  parameter: [
    (variable_name
      !fragment) @variable
    (variable_name
      fragment: (lexeme_fragment) @variable)
  ])

(for_clause
  name: [
    (name
      !fragment) @variable
    (name
      fragment: (lexeme_fragment) @variable)
  ])

(select_clause
  name: [
    (name
      !fragment) @variable
    (name
      fragment: (lexeme_fragment) @variable)
  ])

[
  (positional_parameter
    !fragment) @variable.parameter
  (positional_parameter
    fragment: (lexeme_fragment) @variable.parameter)
]

[
  (special_parameter
    !fragment) @variable.builtin
  (special_parameter
    fragment: (lexeme_fragment) @variable.builtin)
]

(function_definition
  name: [
    (function_name
      !fragment) @function
    (function_name
      fragment: (lexeme_fragment) @function)
  ])

[
  (if_keyword
    !fragment) @keyword.conditional
  (if_keyword
    fragment: (lexeme_fragment) @keyword.conditional)
  (then_keyword
    !fragment) @keyword.conditional
  (then_keyword
    fragment: (lexeme_fragment) @keyword.conditional)
  (elif_keyword
    !fragment) @keyword.conditional
  (elif_keyword
    fragment: (lexeme_fragment) @keyword.conditional)
  (else_keyword
    !fragment) @keyword.conditional
  (else_keyword
    fragment: (lexeme_fragment) @keyword.conditional)
  (fi_keyword
    !fragment) @keyword.conditional
  (fi_keyword
    fragment: (lexeme_fragment) @keyword.conditional)
  (for_keyword
    !fragment) @keyword.repeat
  (for_keyword
    fragment: (lexeme_fragment) @keyword.repeat)
  (do_keyword
    !fragment) @keyword.repeat
  (do_keyword
    fragment: (lexeme_fragment) @keyword.repeat)
  (done_keyword
    !fragment) @keyword.repeat
  (done_keyword
    fragment: (lexeme_fragment) @keyword.repeat)
  (case_keyword
    !fragment) @keyword.conditional
  (case_keyword
    fragment: (lexeme_fragment) @keyword.conditional)
  (esac_keyword
    !fragment) @keyword.conditional
  (esac_keyword
    fragment: (lexeme_fragment) @keyword.conditional)
  (while_keyword
    !fragment) @keyword.repeat
  (while_keyword
    fragment: (lexeme_fragment) @keyword.repeat)
  (until_keyword
    !fragment) @keyword.repeat
  (until_keyword
    fragment: (lexeme_fragment) @keyword.repeat)
]

(case_clause
  in: [
    (in_keyword
      !fragment) @keyword.conditional
    (in_keyword
      fragment: (lexeme_fragment) @keyword.conditional)
  ])

(for_clause
  in: [
    (in_keyword
      !fragment) @keyword.repeat
    (in_keyword
      fragment: (lexeme_fragment) @keyword.repeat)
  ])

(select_clause
  in: [
    (in_keyword
      !fragment) @keyword.repeat
    (in_keyword
      fragment: (lexeme_fragment) @keyword.repeat)
  ])

[
  (arithmetic_operator
    !fragment) @operator
  (arithmetic_operator
    fragment: (lexeme_fragment) @operator)
  (parameter_length_operator
    !fragment) @operator
  (parameter_length_operator
    fragment: (lexeme_fragment) @operator)
  (parameter_value_operator
    !fragment) @operator
  (parameter_value_operator
    fragment: (lexeme_fragment) @operator)
  (parameter_pattern_operator
    !fragment) @operator
  (parameter_pattern_operator
    fragment: (lexeme_fragment) @operator)
  (and_if
    !fragment) @operator
  (and_if
    fragment: (lexeme_fragment) @operator)
  (or_if
    !fragment) @operator
  (or_if
    fragment: (lexeme_fragment) @operator)
  (bang
    !fragment) @operator
  (bang
    fragment: (lexeme_fragment) @operator)
  (dsemi
    !fragment) @operator
  (dsemi
    fragment: (lexeme_fragment) @operator)
  (semi_and
    !fragment) @operator
  (semi_and
    fragment: (lexeme_fragment) @operator)
]

[
  (lessand
    !fragment) @operator
  (lessand
    fragment: (lexeme_fragment) @operator)
  (greatand
    !fragment) @operator
  (greatand
    fragment: (lexeme_fragment) @operator)
  (dgreat
    !fragment) @operator
  (dgreat
    fragment: (lexeme_fragment) @operator)
  (lessgreat
    !fragment) @operator
  (lessgreat
    fragment: (lexeme_fragment) @operator)
  (clobber
    !fragment) @operator
  (clobber
    fragment: (lexeme_fragment) @operator)
  (dless
    !fragment) @operator
  (dless
    fragment: (lexeme_fragment) @operator)
  (dlessdash
    !fragment) @operator
  (dlessdash
    fragment: (lexeme_fragment) @operator)
]

(io_file
  operator: [
    "<" @operator
    ">" @operator
  ])

(assignment_word
  "=" @operator)

(separator_op
  "&" @operator)

[
  (pipe_sequence
    "|" @operator)
  (pattern_list
    "|" @operator)
  (reply_substitution
    "|" @operator)
  (extglob_pattern
    "|" @operator)
  (extglob_group
    "|" @operator)
  (extended_reg_exp
    "|" @operator)
  (regex_source_expression
    "|" @operator)
]

";" @punctuation.delimiter

[
  (brace_group
    [
      "{"
      "}"
    ] @punctuation.bracket)
  (brace_expansion
    [
      "{"
      "}"
    ] @punctuation.bracket)
  (current_shell_substitution
    [
      "{"
      "}"
    ] @punctuation.bracket)
  (reply_substitution
    [
      "{"
      "}"
    ] @punctuation.bracket)
  (io_variable
    [
      "{"
      "}"
    ] @punctuation.bracket)
  (ere_dupl_symbol
    [
      "{"
      "}"
    ] @punctuation.bracket)
]

[
  (function_definition
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (subshell
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (case_item
    ")" @punctuation.bracket)
  (pattern_list
    "(" @punctuation.bracket)
  (array_assignment
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (process_substitution
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (extglob_pattern
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (extglob_group
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (command_substitution
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (conditional_group
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (ere_expression
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (regex_source_expression
    "(" @punctuation.bracket)
  (arithmetic_command
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (arithmetic_for_clause
    ")" @punctuation.bracket)
  (arithmetic_expansion
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
      "[" @punctuation.bracket
      "]" @punctuation.bracket
    ])
  (parenthesized_arithmetic
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
  (parenthesized_arithmetic_source
    [
      "(" @punctuation.bracket
      ")" @punctuation.bracket
    ])
]

(parameter_expansion
  [
    "{"
    "}"
  ] @punctuation.special)

(parameter_expansion
  "$" @punctuation.special
  parameter: (_))

(command_substitution
  "$" @punctuation.special)

(arithmetic_expansion
  "$" @punctuation.special)

(single_quoted
  "'" @punctuation.delimiter)

(double_quoted
  "\"" @punctuation.delimiter)

(dollar_single_quoted
  [
    "$" @punctuation.delimiter
    "'" @punctuation.delimiter
  ])

(backquote_substitution
  "`" @punctuation.delimiter)

(tilde_expansion
  "~" @string.special.path)

(tilde_expansion
  user: (tilde_user
    [
      (literal
        !fragment) @string.special.path
      (literal
        fragment: (lexeme_fragment) @string.special.path)
      (pattern_star_source
        !fragment) @string.special.path
      (pattern_star_source
        fragment: (lexeme_fragment) @string.special.path)
      (pattern_question_source
        !fragment) @string.special.path
      (pattern_question_source
        fragment: (lexeme_fragment) @string.special.path)
    ]))

(tilde_user
  (pattern_bracket_source
    [
      "[" @string.special.path
      "]" @string.special.path
      (pattern_bracket_negation_source
        !fragment) @string.special.path
      (pattern_bracket_negation_source
        fragment: (lexeme_fragment) @string.special.path)
    ]))

(tilde_user
  (pattern_bracket_source
    (pattern_bracket_members_source
      [
        (pattern_bracket_character_source
          !fragment) @string.special.path
        (pattern_bracket_character_source
          fragment: (lexeme_fragment) @string.special.path)
        (pattern_bracket_hyphen_source
          !fragment) @string.special.path
        (pattern_bracket_hyphen_source
          fragment: (lexeme_fragment) @string.special.path)
        (pattern_bracket_range_source
          [
            (pattern_bracket_character_source
              !fragment) @string.special.path
            (pattern_bracket_character_source
              fragment: (lexeme_fragment) @string.special.path)
            (pattern_bracket_hyphen_source
              !fragment) @string.special.path
            (pattern_bracket_hyphen_source
              fragment: (lexeme_fragment) @string.special.path)
            (pattern_bracket_range_operator_source
              !fragment) @string.special.path
            (pattern_bracket_range_operator_source
              fragment: (lexeme_fragment) @string.special.path)
            (pattern_collating_symbol_source
              [
                "[" @string.special.path
                "." @string.special.path
                "]" @string.special.path
                (pattern_collating_symbol_character_source
                  !fragment) @string.special.path
                (pattern_collating_symbol_character_source
                  fragment: (lexeme_fragment) @string.special.path)
              ])
          ])
        (pattern_character_class_source
          [
            "[" @string.special.path
            ":" @string.special.path
            "]" @string.special.path
            (pattern_character_class_content_source
              !fragment) @string.special.path
            (pattern_character_class_content_source
              fragment: (lexeme_fragment) @string.special.path)
          ])
        (pattern_collating_symbol_source
          [
            "[" @string.special.path
            "." @string.special.path
            "]" @string.special.path
            (pattern_collating_symbol_character_source
              !fragment) @string.special.path
            (pattern_collating_symbol_character_source
              fragment: (lexeme_fragment) @string.special.path)
          ])
        (pattern_equivalence_class_source
          [
            "[" @string.special.path
            "=" @string.special.path
            "]" @string.special.path
            (pattern_equivalence_class_character_source
              !fragment) @string.special.path
            (pattern_equivalence_class_character_source
              fragment: (lexeme_fragment) @string.special.path)
          ])
      ])))

(here_end
  word: (word
    [
      (literal
        !fragment) @label
      (literal
        fragment: (lexeme_fragment) @label)
      (pattern_star_source
        !fragment) @label
      (pattern_star_source
        fragment: (lexeme_fragment) @label)
      (pattern_question_source
        !fragment) @label
      (pattern_question_source
        fragment: (lexeme_fragment) @label)
    ]))

(here_end
  word: (word
    (single_quoted
      [
        (single_quote_content
          !fragment) @label
        (single_quote_content
          fragment: (lexeme_fragment) @label)
      ])))

(here_end
  word: (word
    (double_quoted
      [
        (double_quote_text
          !fragment) @label
        (double_quote_text
          fragment: (lexeme_fragment) @label)
      ])))

(here_end
  word: (word
    (dollar_single_quoted
      [
        (dollar_single_quote_text
          !fragment) @label
        (dollar_single_quote_text
          fragment: (lexeme_fragment) @label)
      ])))

(here_end
  word: (word
    (pattern_bracket_source
      [
        "[" @label
        "]" @label
        (pattern_bracket_negation_source
          !fragment) @label
        (pattern_bracket_negation_source
          fragment: (lexeme_fragment) @label)
        (pattern_bracket_members_source
          [
            (pattern_bracket_character_source
              !fragment) @label
            (pattern_bracket_character_source
              fragment: (lexeme_fragment) @label)
            (pattern_bracket_hyphen_source
              !fragment) @label
            (pattern_bracket_hyphen_source
              fragment: (lexeme_fragment) @label)
            (single_quoted
              [
                (single_quote_content
                  !fragment) @label
                (single_quote_content
                  fragment: (lexeme_fragment) @label)
              ])
            (double_quoted
              [
                (double_quote_text
                  !fragment) @label
                (double_quote_text
                  fragment: (lexeme_fragment) @label)
              ])
            (locale_quoted
              [
                (double_quote_text
                  !fragment) @label
                (double_quote_text
                  fragment: (lexeme_fragment) @label)
              ])
            (dollar_single_quoted
              [
                (dollar_single_quote_text
                  !fragment) @label
                (dollar_single_quote_text
                  fragment: (lexeme_fragment) @label)
              ])
            (pattern_bracket_range_source
              [
                (pattern_bracket_character_source
                  !fragment) @label
                (pattern_bracket_character_source
                  fragment: (lexeme_fragment) @label)
                (pattern_bracket_hyphen_source
                  !fragment) @label
                (pattern_bracket_hyphen_source
                  fragment: (lexeme_fragment) @label)
                (single_quoted
                  [
                    (single_quote_content
                      !fragment) @label
                    (single_quote_content
                      fragment: (lexeme_fragment) @label)
                  ])
                (double_quoted
                  [
                    (double_quote_text
                      !fragment) @label
                    (double_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
                (locale_quoted
                  [
                    (double_quote_text
                      !fragment) @label
                    (double_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
                (dollar_single_quoted
                  [
                    (dollar_single_quote_text
                      !fragment) @label
                    (dollar_single_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
                (pattern_bracket_range_operator_source
                  !fragment) @label
                (pattern_bracket_range_operator_source
                  fragment: (lexeme_fragment) @label)
                (pattern_collating_symbol_source
                  [
                    "[" @label
                    "." @label
                    "]" @label
                    (pattern_collating_symbol_character_source
                      !fragment) @label
                    (pattern_collating_symbol_character_source
                      fragment: (lexeme_fragment) @label)
                    (single_quoted
                      [
                        (single_quote_content
                          !fragment) @label
                        (single_quote_content
                          fragment: (lexeme_fragment) @label)
                      ])
                    (double_quoted
                      [
                        (double_quote_text
                          !fragment) @label
                        (double_quote_text
                          fragment: (lexeme_fragment) @label)
                      ])
                    (locale_quoted
                      [
                        (double_quote_text
                          !fragment) @label
                        (double_quote_text
                          fragment: (lexeme_fragment) @label)
                      ])
                    (dollar_single_quoted
                      [
                        (dollar_single_quote_text
                          !fragment) @label
                        (dollar_single_quote_text
                          fragment: (lexeme_fragment) @label)
                      ])
                  ])
              ])
            (pattern_character_class_source
              [
                "[" @label
                ":" @label
                "]" @label
                (pattern_character_class_content_source
                  !fragment) @label
                (pattern_character_class_content_source
                  fragment: (lexeme_fragment) @label)
                (single_quoted
                  [
                    (single_quote_content
                      !fragment) @label
                    (single_quote_content
                      fragment: (lexeme_fragment) @label)
                  ])
                (double_quoted
                  [
                    (double_quote_text
                      !fragment) @label
                    (double_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
                (locale_quoted
                  [
                    (double_quote_text
                      !fragment) @label
                    (double_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
                (dollar_single_quoted
                  [
                    (dollar_single_quote_text
                      !fragment) @label
                    (dollar_single_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
              ])
            (pattern_collating_symbol_source
              [
                "[" @label
                "." @label
                "]" @label
                (pattern_collating_symbol_character_source
                  !fragment) @label
                (pattern_collating_symbol_character_source
                  fragment: (lexeme_fragment) @label)
                (single_quoted
                  [
                    (single_quote_content
                      !fragment) @label
                    (single_quote_content
                      fragment: (lexeme_fragment) @label)
                  ])
                (double_quoted
                  [
                    (double_quote_text
                      !fragment) @label
                    (double_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
                (locale_quoted
                  [
                    (double_quote_text
                      !fragment) @label
                    (double_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
                (dollar_single_quoted
                  [
                    (dollar_single_quote_text
                      !fragment) @label
                    (dollar_single_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
              ])
            (pattern_equivalence_class_source
              [
                "[" @label
                "=" @label
                "]" @label
                (pattern_equivalence_class_character_source
                  !fragment) @label
                (pattern_equivalence_class_character_source
                  fragment: (lexeme_fragment) @label)
                (single_quoted
                  [
                    (single_quote_content
                      !fragment) @label
                    (single_quote_content
                      fragment: (lexeme_fragment) @label)
                  ])
                (double_quoted
                  [
                    (double_quote_text
                      !fragment) @label
                    (double_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
                (locale_quoted
                  [
                    (double_quote_text
                      !fragment) @label
                    (double_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
                (dollar_single_quoted
                  [
                    (dollar_single_quote_text
                      !fragment) @label
                    (dollar_single_quote_text
                      fragment: (lexeme_fragment) @label)
                  ])
              ])
          ])
      ])))

[
  (here_document_end_text
    !fragment) @label
  (here_document_end_text
    fragment: (lexeme_fragment) @label)
]

(simple_command
  name: (word
    [
      (literal
        !fragment) @function.call
      (literal
        fragment: (lexeme_fragment) @function.call)
    ]))

(parameter_pattern
  [
    (literal
      !fragment) @string.regexp
    (literal
      fragment: (lexeme_fragment) @string.regexp)
    (pattern_star_source
      !fragment) @character.special
    (pattern_star_source
      fragment: (lexeme_fragment) @character.special)
    (pattern_question_source
      !fragment) @character.special
    (pattern_question_source
      fragment: (lexeme_fragment) @character.special)
  ])

(conditional_pattern
  [
    (literal
      !fragment) @string.regexp
    (literal
      fragment: (lexeme_fragment) @string.regexp)
    (pattern_star_source
      !fragment) @character.special
    (pattern_star_source
      fragment: (lexeme_fragment) @character.special)
    (pattern_question_source
      !fragment) @character.special
    (pattern_question_source
      fragment: (lexeme_fragment) @character.special)
  ])

(extglob_alternative
  [
    (literal
      !fragment) @string.regexp
    (literal
      fragment: (lexeme_fragment) @string.regexp)
    (pattern_star_source
      !fragment) @character.special
    (pattern_star_source
      fragment: (lexeme_fragment) @character.special)
    (pattern_question_source
      !fragment) @character.special
    (pattern_question_source
      fragment: (lexeme_fragment) @character.special)
  ])

(pattern_list
  (word
    [
      (literal
        !fragment) @string.regexp
      (literal
        fragment: (lexeme_fragment) @string.regexp)
      (pattern_star_source
        !fragment) @character.special
      (pattern_star_source
        fragment: (lexeme_fragment) @character.special)
      (pattern_question_source
        !fragment) @character.special
      (pattern_question_source
        fragment: (lexeme_fragment) @character.special)
    ]))

(simple_command
  name: (word
    [
      (pattern_star_source
        !fragment) @character.special
      (pattern_star_source
        fragment: (lexeme_fragment) @character.special)
      (pattern_question_source
        !fragment) @character.special
      (pattern_question_source
        fragment: (lexeme_fragment) @character.special)
    ]))

(simple_command
  argument: (word
    [
      (pattern_star_source
        !fragment) @character.special
      (pattern_star_source
        fragment: (lexeme_fragment) @character.special)
      (pattern_question_source
        !fragment) @character.special
      (pattern_question_source
        fragment: (lexeme_fragment) @character.special)
    ]))

(word_list
  word: (word
    [
      (pattern_star_source
        !fragment) @character.special
      (pattern_star_source
        fragment: (lexeme_fragment) @character.special)
      (pattern_question_source
        !fragment) @character.special
      (pattern_question_source
        fragment: (lexeme_fragment) @character.special)
    ]))

(array_assignment
  element: (word
    [
      (pattern_star_source
        !fragment) @character.special
      (pattern_star_source
        fragment: (lexeme_fragment) @character.special)
      (pattern_question_source
        !fragment) @character.special
      (pattern_question_source
        fragment: (lexeme_fragment) @character.special)
    ]))

(brace_alternative
  [
    (pattern_star_source
      !fragment) @character.special
    (pattern_star_source
      fragment: (lexeme_fragment) @character.special)
    (pattern_question_source
      !fragment) @character.special
    (pattern_question_source
      fragment: (lexeme_fragment) @character.special)
  ])

(io_file
  filename: (word
    [
      (pattern_star_source
        !fragment) @character.special
      (pattern_star_source
        fragment: (lexeme_fragment) @character.special)
      (pattern_question_source
        !fragment) @character.special
      (pattern_question_source
        fragment: (lexeme_fragment) @character.special)
    ]))

(pattern_list
  (word
    (pattern_bracket_source
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
        (pattern_bracket_negation_source
          !fragment) @operator
        (pattern_bracket_negation_source
          fragment: (lexeme_fragment) @operator)
        (pattern_bracket_members_source
          [
            (pattern_bracket_character_source
              !fragment) @character
            (pattern_bracket_character_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_hyphen_source
              !fragment) @character
            (pattern_bracket_hyphen_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_range_source
              [
                (pattern_bracket_character_source
                  !fragment) @character
                (pattern_bracket_character_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_hyphen_source
                  !fragment) @character
                (pattern_bracket_hyphen_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_range_operator_source
                  !fragment) @operator
                (pattern_bracket_range_operator_source
                  fragment: (lexeme_fragment) @operator)
                (pattern_collating_symbol_source
                  [
                    "[" @punctuation.bracket
                    "." @punctuation.delimiter
                    "]" @punctuation.bracket
                    (pattern_collating_symbol_character_source
                      !fragment) @character.special
                    (pattern_collating_symbol_character_source
                      fragment: (lexeme_fragment) @character.special)
                  ])
              ])
            (pattern_character_class_source
              [
                "[" @punctuation.bracket
                ":" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_character_class_content_source
                  !fragment) @character.special
                (pattern_character_class_content_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_collating_symbol_source
              [
                "[" @punctuation.bracket
                "." @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_collating_symbol_character_source
                  !fragment) @character.special
                (pattern_collating_symbol_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_equivalence_class_source
              [
                "[" @punctuation.bracket
                "=" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_equivalence_class_character_source
                  !fragment) @character.special
                (pattern_equivalence_class_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
          ])
      ])))

(parameter_pattern
  (pattern_bracket_source
    [
      "[" @punctuation.bracket
      "]" @punctuation.bracket
      (pattern_bracket_negation_source
        !fragment) @operator
      (pattern_bracket_negation_source
        fragment: (lexeme_fragment) @operator)
      (pattern_bracket_members_source
        [
          (pattern_bracket_character_source
            !fragment) @character
          (pattern_bracket_character_source
            fragment: (lexeme_fragment) @character)
          (pattern_bracket_hyphen_source
            !fragment) @character
          (pattern_bracket_hyphen_source
            fragment: (lexeme_fragment) @character)
          (pattern_bracket_range_source
            [
              (pattern_bracket_character_source
                !fragment) @character
              (pattern_bracket_character_source
                fragment: (lexeme_fragment) @character)
              (pattern_bracket_hyphen_source
                !fragment) @character
              (pattern_bracket_hyphen_source
                fragment: (lexeme_fragment) @character)
              (pattern_bracket_range_operator_source
                !fragment) @operator
              (pattern_bracket_range_operator_source
                fragment: (lexeme_fragment) @operator)
              (pattern_collating_symbol_source
                [
                  "[" @punctuation.bracket
                  "." @punctuation.delimiter
                  "]" @punctuation.bracket
                  (pattern_collating_symbol_character_source
                    !fragment) @character.special
                  (pattern_collating_symbol_character_source
                    fragment: (lexeme_fragment) @character.special)
                ])
            ])
          (pattern_character_class_source
            [
              "[" @punctuation.bracket
              ":" @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_character_class_content_source
                !fragment) @character.special
              (pattern_character_class_content_source
                fragment: (lexeme_fragment) @character.special)
            ])
          (pattern_collating_symbol_source
            [
              "[" @punctuation.bracket
              "." @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_collating_symbol_character_source
                !fragment) @character.special
              (pattern_collating_symbol_character_source
                fragment: (lexeme_fragment) @character.special)
            ])
          (pattern_equivalence_class_source
            [
              "[" @punctuation.bracket
              "=" @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_equivalence_class_character_source
                !fragment) @character.special
              (pattern_equivalence_class_character_source
                fragment: (lexeme_fragment) @character.special)
            ])
        ])
    ]))

(conditional_pattern
  (pattern_bracket_source
    [
      "[" @punctuation.bracket
      "]" @punctuation.bracket
      (pattern_bracket_negation_source
        !fragment) @operator
      (pattern_bracket_negation_source
        fragment: (lexeme_fragment) @operator)
      (pattern_bracket_members_source
        [
          (pattern_bracket_character_source
            !fragment) @character
          (pattern_bracket_character_source
            fragment: (lexeme_fragment) @character)
          (pattern_bracket_hyphen_source
            !fragment) @character
          (pattern_bracket_hyphen_source
            fragment: (lexeme_fragment) @character)
          (pattern_bracket_range_source
            [
              (pattern_bracket_character_source
                !fragment) @character
              (pattern_bracket_character_source
                fragment: (lexeme_fragment) @character)
              (pattern_bracket_hyphen_source
                !fragment) @character
              (pattern_bracket_hyphen_source
                fragment: (lexeme_fragment) @character)
              (pattern_bracket_range_operator_source
                !fragment) @operator
              (pattern_bracket_range_operator_source
                fragment: (lexeme_fragment) @operator)
              (pattern_collating_symbol_source
                [
                  "[" @punctuation.bracket
                  "." @punctuation.delimiter
                  "]" @punctuation.bracket
                  (pattern_collating_symbol_character_source
                    !fragment) @character.special
                  (pattern_collating_symbol_character_source
                    fragment: (lexeme_fragment) @character.special)
                ])
            ])
          (pattern_character_class_source
            [
              "[" @punctuation.bracket
              ":" @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_character_class_content_source
                !fragment) @character.special
              (pattern_character_class_content_source
                fragment: (lexeme_fragment) @character.special)
            ])
          (pattern_collating_symbol_source
            [
              "[" @punctuation.bracket
              "." @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_collating_symbol_character_source
                !fragment) @character.special
              (pattern_collating_symbol_character_source
                fragment: (lexeme_fragment) @character.special)
            ])
          (pattern_equivalence_class_source
            [
              "[" @punctuation.bracket
              "=" @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_equivalence_class_character_source
                !fragment) @character.special
              (pattern_equivalence_class_character_source
                fragment: (lexeme_fragment) @character.special)
            ])
        ])
    ]))

(extglob_alternative
  (pattern_bracket_source
    [
      "[" @punctuation.bracket
      "]" @punctuation.bracket
      (pattern_bracket_negation_source
        !fragment) @operator
      (pattern_bracket_negation_source
        fragment: (lexeme_fragment) @operator)
      (pattern_bracket_members_source
        [
          (pattern_bracket_character_source
            !fragment) @character
          (pattern_bracket_character_source
            fragment: (lexeme_fragment) @character)
          (pattern_bracket_hyphen_source
            !fragment) @character
          (pattern_bracket_hyphen_source
            fragment: (lexeme_fragment) @character)
          (pattern_bracket_range_source
            [
              (pattern_bracket_character_source
                !fragment) @character
              (pattern_bracket_character_source
                fragment: (lexeme_fragment) @character)
              (pattern_bracket_hyphen_source
                !fragment) @character
              (pattern_bracket_hyphen_source
                fragment: (lexeme_fragment) @character)
              (pattern_bracket_range_operator_source
                !fragment) @operator
              (pattern_bracket_range_operator_source
                fragment: (lexeme_fragment) @operator)
              (pattern_collating_symbol_source
                [
                  "[" @punctuation.bracket
                  "." @punctuation.delimiter
                  "]" @punctuation.bracket
                  (pattern_collating_symbol_character_source
                    !fragment) @character.special
                  (pattern_collating_symbol_character_source
                    fragment: (lexeme_fragment) @character.special)
                ])
            ])
          (pattern_character_class_source
            [
              "[" @punctuation.bracket
              ":" @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_character_class_content_source
                !fragment) @character.special
              (pattern_character_class_content_source
                fragment: (lexeme_fragment) @character.special)
            ])
          (pattern_collating_symbol_source
            [
              "[" @punctuation.bracket
              "." @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_collating_symbol_character_source
                !fragment) @character.special
              (pattern_collating_symbol_character_source
                fragment: (lexeme_fragment) @character.special)
            ])
          (pattern_equivalence_class_source
            [
              "[" @punctuation.bracket
              "=" @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_equivalence_class_character_source
                !fragment) @character.special
              (pattern_equivalence_class_character_source
                fragment: (lexeme_fragment) @character.special)
            ])
        ])
    ]))

(simple_command
  name: (word
    (pattern_bracket_source
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
        (pattern_bracket_negation_source
          !fragment) @operator
        (pattern_bracket_negation_source
          fragment: (lexeme_fragment) @operator)
        (pattern_bracket_members_source
          [
            (pattern_bracket_character_source
              !fragment) @character
            (pattern_bracket_character_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_hyphen_source
              !fragment) @character
            (pattern_bracket_hyphen_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_range_source
              [
                (pattern_bracket_character_source
                  !fragment) @character
                (pattern_bracket_character_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_hyphen_source
                  !fragment) @character
                (pattern_bracket_hyphen_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_range_operator_source
                  !fragment) @operator
                (pattern_bracket_range_operator_source
                  fragment: (lexeme_fragment) @operator)
                (pattern_collating_symbol_source
                  [
                    "[" @punctuation.bracket
                    "." @punctuation.delimiter
                    "]" @punctuation.bracket
                    (pattern_collating_symbol_character_source
                      !fragment) @character.special
                    (pattern_collating_symbol_character_source
                      fragment: (lexeme_fragment) @character.special)
                  ])
              ])
            (pattern_character_class_source
              [
                "[" @punctuation.bracket
                ":" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_character_class_content_source
                  !fragment) @character.special
                (pattern_character_class_content_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_collating_symbol_source
              [
                "[" @punctuation.bracket
                "." @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_collating_symbol_character_source
                  !fragment) @character.special
                (pattern_collating_symbol_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_equivalence_class_source
              [
                "[" @punctuation.bracket
                "=" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_equivalence_class_character_source
                  !fragment) @character.special
                (pattern_equivalence_class_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
          ])
      ])))

(simple_command
  argument: (word
    (pattern_bracket_source
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
        (pattern_bracket_negation_source
          !fragment) @operator
        (pattern_bracket_negation_source
          fragment: (lexeme_fragment) @operator)
        (pattern_bracket_members_source
          [
            (pattern_bracket_character_source
              !fragment) @character
            (pattern_bracket_character_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_hyphen_source
              !fragment) @character
            (pattern_bracket_hyphen_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_range_source
              [
                (pattern_bracket_character_source
                  !fragment) @character
                (pattern_bracket_character_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_hyphen_source
                  !fragment) @character
                (pattern_bracket_hyphen_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_range_operator_source
                  !fragment) @operator
                (pattern_bracket_range_operator_source
                  fragment: (lexeme_fragment) @operator)
                (pattern_collating_symbol_source
                  [
                    "[" @punctuation.bracket
                    "." @punctuation.delimiter
                    "]" @punctuation.bracket
                    (pattern_collating_symbol_character_source
                      !fragment) @character.special
                    (pattern_collating_symbol_character_source
                      fragment: (lexeme_fragment) @character.special)
                  ])
              ])
            (pattern_character_class_source
              [
                "[" @punctuation.bracket
                ":" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_character_class_content_source
                  !fragment) @character.special
                (pattern_character_class_content_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_collating_symbol_source
              [
                "[" @punctuation.bracket
                "." @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_collating_symbol_character_source
                  !fragment) @character.special
                (pattern_collating_symbol_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_equivalence_class_source
              [
                "[" @punctuation.bracket
                "=" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_equivalence_class_character_source
                  !fragment) @character.special
                (pattern_equivalence_class_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
          ])
      ])))

(word_list
  word: (word
    (pattern_bracket_source
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
        (pattern_bracket_negation_source
          !fragment) @operator
        (pattern_bracket_negation_source
          fragment: (lexeme_fragment) @operator)
        (pattern_bracket_members_source
          [
            (pattern_bracket_character_source
              !fragment) @character
            (pattern_bracket_character_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_hyphen_source
              !fragment) @character
            (pattern_bracket_hyphen_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_range_source
              [
                (pattern_bracket_character_source
                  !fragment) @character
                (pattern_bracket_character_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_hyphen_source
                  !fragment) @character
                (pattern_bracket_hyphen_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_range_operator_source
                  !fragment) @operator
                (pattern_bracket_range_operator_source
                  fragment: (lexeme_fragment) @operator)
                (pattern_collating_symbol_source
                  [
                    "[" @punctuation.bracket
                    "." @punctuation.delimiter
                    "]" @punctuation.bracket
                    (pattern_collating_symbol_character_source
                      !fragment) @character.special
                    (pattern_collating_symbol_character_source
                      fragment: (lexeme_fragment) @character.special)
                  ])
              ])
            (pattern_character_class_source
              [
                "[" @punctuation.bracket
                ":" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_character_class_content_source
                  !fragment) @character.special
                (pattern_character_class_content_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_collating_symbol_source
              [
                "[" @punctuation.bracket
                "." @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_collating_symbol_character_source
                  !fragment) @character.special
                (pattern_collating_symbol_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_equivalence_class_source
              [
                "[" @punctuation.bracket
                "=" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_equivalence_class_character_source
                  !fragment) @character.special
                (pattern_equivalence_class_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
          ])
      ])))

(array_assignment
  element: (word
    (pattern_bracket_source
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
        (pattern_bracket_negation_source
          !fragment) @operator
        (pattern_bracket_negation_source
          fragment: (lexeme_fragment) @operator)
        (pattern_bracket_members_source
          [
            (pattern_bracket_character_source
              !fragment) @character
            (pattern_bracket_character_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_hyphen_source
              !fragment) @character
            (pattern_bracket_hyphen_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_range_source
              [
                (pattern_bracket_character_source
                  !fragment) @character
                (pattern_bracket_character_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_hyphen_source
                  !fragment) @character
                (pattern_bracket_hyphen_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_range_operator_source
                  !fragment) @operator
                (pattern_bracket_range_operator_source
                  fragment: (lexeme_fragment) @operator)
                (pattern_collating_symbol_source
                  [
                    "[" @punctuation.bracket
                    "." @punctuation.delimiter
                    "]" @punctuation.bracket
                    (pattern_collating_symbol_character_source
                      !fragment) @character.special
                    (pattern_collating_symbol_character_source
                      fragment: (lexeme_fragment) @character.special)
                  ])
              ])
            (pattern_character_class_source
              [
                "[" @punctuation.bracket
                ":" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_character_class_content_source
                  !fragment) @character.special
                (pattern_character_class_content_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_collating_symbol_source
              [
                "[" @punctuation.bracket
                "." @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_collating_symbol_character_source
                  !fragment) @character.special
                (pattern_collating_symbol_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_equivalence_class_source
              [
                "[" @punctuation.bracket
                "=" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_equivalence_class_character_source
                  !fragment) @character.special
                (pattern_equivalence_class_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
          ])
      ])))

(brace_alternative
  (pattern_bracket_source
    [
      "[" @punctuation.bracket
      "]" @punctuation.bracket
      (pattern_bracket_negation_source
        !fragment) @operator
      (pattern_bracket_negation_source
        fragment: (lexeme_fragment) @operator)
      (pattern_bracket_members_source
        [
          (pattern_bracket_character_source
            !fragment) @character
          (pattern_bracket_character_source
            fragment: (lexeme_fragment) @character)
          (pattern_bracket_hyphen_source
            !fragment) @character
          (pattern_bracket_hyphen_source
            fragment: (lexeme_fragment) @character)
          (pattern_bracket_range_source
            [
              (pattern_bracket_character_source
                !fragment) @character
              (pattern_bracket_character_source
                fragment: (lexeme_fragment) @character)
              (pattern_bracket_hyphen_source
                !fragment) @character
              (pattern_bracket_hyphen_source
                fragment: (lexeme_fragment) @character)
              (pattern_bracket_range_operator_source
                !fragment) @operator
              (pattern_bracket_range_operator_source
                fragment: (lexeme_fragment) @operator)
              (pattern_collating_symbol_source
                [
                  "[" @punctuation.bracket
                  "." @punctuation.delimiter
                  "]" @punctuation.bracket
                  (pattern_collating_symbol_character_source
                    !fragment) @character.special
                  (pattern_collating_symbol_character_source
                    fragment: (lexeme_fragment) @character.special)
                ])
            ])
          (pattern_character_class_source
            [
              "[" @punctuation.bracket
              ":" @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_character_class_content_source
                !fragment) @character.special
              (pattern_character_class_content_source
                fragment: (lexeme_fragment) @character.special)
            ])
          (pattern_collating_symbol_source
            [
              "[" @punctuation.bracket
              "." @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_collating_symbol_character_source
                !fragment) @character.special
              (pattern_collating_symbol_character_source
                fragment: (lexeme_fragment) @character.special)
            ])
          (pattern_equivalence_class_source
            [
              "[" @punctuation.bracket
              "=" @punctuation.delimiter
              "]" @punctuation.bracket
              (pattern_equivalence_class_character_source
                !fragment) @character.special
              (pattern_equivalence_class_character_source
                fragment: (lexeme_fragment) @character.special)
            ])
        ])
    ]))

(io_file
  filename: (word
    (pattern_bracket_source
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
        (pattern_bracket_negation_source
          !fragment) @operator
        (pattern_bracket_negation_source
          fragment: (lexeme_fragment) @operator)
        (pattern_bracket_members_source
          [
            (pattern_bracket_character_source
              !fragment) @character
            (pattern_bracket_character_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_hyphen_source
              !fragment) @character
            (pattern_bracket_hyphen_source
              fragment: (lexeme_fragment) @character)
            (pattern_bracket_range_source
              [
                (pattern_bracket_character_source
                  !fragment) @character
                (pattern_bracket_character_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_hyphen_source
                  !fragment) @character
                (pattern_bracket_hyphen_source
                  fragment: (lexeme_fragment) @character)
                (pattern_bracket_range_operator_source
                  !fragment) @operator
                (pattern_bracket_range_operator_source
                  fragment: (lexeme_fragment) @operator)
                (pattern_collating_symbol_source
                  [
                    "[" @punctuation.bracket
                    "." @punctuation.delimiter
                    "]" @punctuation.bracket
                    (pattern_collating_symbol_character_source
                      !fragment) @character.special
                    (pattern_collating_symbol_character_source
                      fragment: (lexeme_fragment) @character.special)
                  ])
              ])
            (pattern_character_class_source
              [
                "[" @punctuation.bracket
                ":" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_character_class_content_source
                  !fragment) @character.special
                (pattern_character_class_content_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_collating_symbol_source
              [
                "[" @punctuation.bracket
                "." @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_collating_symbol_character_source
                  !fragment) @character.special
                (pattern_collating_symbol_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
            (pattern_equivalence_class_source
              [
                "[" @punctuation.bracket
                "=" @punctuation.delimiter
                "]" @punctuation.bracket
                (pattern_equivalence_class_character_source
                  !fragment) @character.special
                (pattern_equivalence_class_character_source
                  fragment: (lexeme_fragment) @character.special)
              ])
          ])
      ])))

[
  (function_keyword
    !fragment) @keyword.function
  (function_keyword
    fragment: (lexeme_fragment) @keyword.function)
  (select_keyword
    !fragment) @keyword.repeat
  (select_keyword
    fragment: (lexeme_fragment) @keyword.repeat)
  (coproc_keyword
    !fragment) @keyword
  (coproc_keyword
    fragment: (lexeme_fragment) @keyword)
  (time_keyword
    !fragment) @keyword
  (time_keyword
    fragment: (lexeme_fragment) @keyword)
]

[
  (declaration_name
    !fragment) @function.call
  (declaration_name
    fragment: (lexeme_fragment) @function.call)
]

(coproc
  name: (word
    [
      (literal
        !fragment) @label
      (literal
        fragment: (lexeme_fragment) @label)
    ]))

[
  (time_option
    !fragment) @keyword.modifier
  (time_option
    fragment: (lexeme_fragment) @keyword.modifier)
]

[
  (assignment_append
    !fragment) @operator
  (assignment_append
    fragment: (lexeme_fragment) @operator)
  (conditional_unary_operator
    !fragment) @operator
  (conditional_unary_operator
    fragment: (lexeme_fragment) @operator)
  (conditional_binary_operator
    !fragment) @operator
  (conditional_binary_operator
    fragment: (lexeme_fragment) @operator)
  (conditional_match_operator
    !fragment) @operator
  (conditional_match_operator
    fragment: (lexeme_fragment) @operator)
  (conditional_regex_operator
    !fragment) @operator
  (conditional_regex_operator
    fragment: (lexeme_fragment) @operator)
  (conditional_not
    !fragment) @operator
  (conditional_not
    fragment: (lexeme_fragment) @operator)
  (pipe_and
    !fragment) @operator
  (pipe_and
    fragment: (lexeme_fragment) @operator)
  (dsemi_and
    !fragment) @operator
  (dsemi_and
    fragment: (lexeme_fragment) @operator)
  (andgreat
    !fragment) @operator
  (andgreat
    fragment: (lexeme_fragment) @operator)
  (anddgreat
    !fragment) @operator
  (anddgreat
    fragment: (lexeme_fragment) @operator)
  (here_string_operator
    !fragment) @operator
  (here_string_operator
    fragment: (lexeme_fragment) @operator)
  (parameter_indirection_operator
    !fragment) @operator
  (parameter_indirection_operator
    fragment: (lexeme_fragment) @operator)
  (parameter_names_operator
    !fragment) @operator
  (parameter_names_operator
    fragment: (lexeme_fragment) @operator)
  (parameter_substring_operator
    !fragment) @operator
  (parameter_substring_operator
    fragment: (lexeme_fragment) @operator)
  (parameter_replacement_operator
    !fragment) @operator
  (parameter_replacement_operator
    fragment: (lexeme_fragment) @operator)
  (parameter_case_operator
    !fragment) @operator
  (parameter_case_operator
    fragment: (lexeme_fragment) @operator)
  (extglob_operator
    !fragment) @operator
  (extglob_operator
    fragment: (lexeme_fragment) @operator)
]

(parameter_transformation
  [
    (parameter_transformation_operator
      !fragment) @operator
    (parameter_transformation_operator
      fragment: (lexeme_fragment) @operator)
  ])

[
  (parameter_transformation_code
    !fragment) @character.special
  (parameter_transformation_code
    fragment: (lexeme_fragment) @character.special)
]

[
  (parameter_replacement_reference
    !fragment) @string.special.symbol
  (parameter_replacement_reference
    fragment: (lexeme_fragment) @string.special.symbol)
]

(locale_quoted
  [
    "$" @punctuation.delimiter
    "\"" @punctuation.delimiter
  ])

(brace_sign) @operator

[
  (brace_endpoint
    !sign
    !fragment) @string
  (brace_endpoint
    fragment: (lexeme_fragment) @string)
]

[
  (brace_increment
    !sign
    !fragment) @number
  (brace_endpoint
    (number_digits
      !fragment) @number)
  (brace_increment
    (number_digits
      !fragment) @number)
  (brace_endpoint
    (number_digits
      fragment: (lexeme_fragment) @number))
  (brace_increment
    (number_digits
      fragment: (lexeme_fragment) @number))
  (brace_increment
    fragment: (lexeme_fragment) @number)
]

[
  (ordinary_character
    !fragment) @string.regexp
  (ordinary_character
    fragment: (lexeme_fragment) @string.regexp)
]

[
  (end_range
    [
      (collating_element_single
        !fragment) @string.regexp
      (collating_element_single
        fragment: (lexeme_fragment) @string.regexp)
    ])
  (collating_symbol
    [
      (collating_element_single
        !fragment) @character.special
      (collating_element_single
        fragment: (lexeme_fragment) @character.special)
    ])
  (equivalence_class
    [
      (collating_element_single
        !fragment) @character.special
      (collating_element_single
        fragment: (lexeme_fragment) @character.special)
    ])
  (collating_element_multi
    !fragment) @character.special
  (collating_element_multi
    fragment: (lexeme_fragment) @character.special)
  (class_name
    !fragment) @character.special
  (class_name
    fragment: (lexeme_fragment) @character.special)
  (meta_character
    !fragment) @character.special
  (meta_character
    fragment: (lexeme_fragment) @character.special)
]

(one_char_or_coll_elem_ere
  "." @character.special)

(ere_expression
  [
    "^" @operator
    "$" @operator
  ])

[
  (repetition_modifier
    !fragment) @operator
  (repetition_modifier
    fragment: (lexeme_fragment) @operator)
]

[
  (duplication_count
    !fragment) @number
  (duplication_count
    fragment: (lexeme_fragment) @number)
]

(ere_dupl_symbol
  [
    "*" @operator
    "+" @operator
    "?" @operator
  ])

(ere_dupl_symbol
  "," @punctuation.delimiter)

(nonmatching_list
  "^" @operator)

(start_range
  "-" @operator)

[
  (range_expression
    "-" @string.regexp)
  (bracket_list
    "-" @string.regexp)
]

[
  (bracket_expression
    [
      "[" @punctuation.bracket
      "]" @punctuation.bracket
    ])
  (character_class
    [
      "[" @punctuation.bracket
      "]" @punctuation.bracket
    ])
  (collating_symbol
    [
      "[" @punctuation.bracket
      "]" @punctuation.bracket
    ])
  (equivalence_class
    [
      "[" @punctuation.bracket
      "]" @punctuation.bracket
    ])
]

(character_class
  ":" @punctuation.delimiter)

(collating_symbol
  "." @punctuation.delimiter)

(equivalence_class
  "=" @punctuation.delimiter)

[
  (conditional_open
    !fragment) @punctuation.bracket
  (conditional_open
    fragment: (lexeme_fragment) @punctuation.bracket)
  (conditional_close
    !fragment) @punctuation.bracket
  (conditional_close
    fragment: (lexeme_fragment) @punctuation.bracket)
  (arithmetic_for_open
    !fragment) @punctuation.bracket
  (arithmetic_for_open
    fragment: (lexeme_fragment) @punctuation.bracket)
]

[
  (arithmetic_array_reference
    subscript: (array_subscript
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
      ]))
  (array_element_assignment
    subscript: (array_subscript
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
      ]))
  (array_reference
    subscript: (array_subscript
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
      ]))
  (assignment_word
    subscript: (array_subscript
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
      ]))
  (io_variable
    subscript: (array_subscript
      [
        "[" @punctuation.bracket
        "]" @punctuation.bracket
      ]))
]

(brace_expansion
  "," @punctuation.delimiter)

(brace_sequence
  [
    (brace_sequence_separator
      !fragment) @punctuation.delimiter
    (brace_sequence_separator
      fragment: (lexeme_fragment) @punctuation.delimiter)
  ])

(parameter_substring
  [
    (parameter_substring_separator
      !fragment) @punctuation.delimiter
    (parameter_substring_separator
      fragment: (lexeme_fragment) @punctuation.delimiter)
  ])

(parameter_replacement
  [
    (parameter_replacement_separator
      !fragment) @punctuation.delimiter
    (parameter_replacement_separator
      fragment: (lexeme_fragment) @punctuation.delimiter)
  ])

(array_element_assignment
  "=" @operator)

(process_substitution
  direction: [
    "<" @operator
    ">" @operator
  ])

(current_shell_substitution
  "$" @punctuation.special)

(reply_substitution
  "$" @punctuation.special)

(here_end
  word: (word
    (locale_quoted
      [
        (double_quote_text
          !fragment) @label
        (double_quote_text
          fragment: (lexeme_fragment) @label)
      ])))

(line_continuation) @punctuation.special
