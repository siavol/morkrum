Feature: Usage stats
  The owner can see how much Morkrum is used: rooms, people and keystrokes,
  as counts only. No room names, no names of people, nothing anyone typed.

  Scenario: The stats page adds up the last 7 days
    Given in the last hour 3 people joined a room and 2 of them typed 120 keystrokes
    And 2 days ago a room had 4 people at once
    When Ilya opens the stats page
    Then Ilya sees 2 rooms
    And Ilya sees 3 people joined
    And Ilya sees 2 of them typed
    And Ilya sees 120 keystrokes
    And Ilya sees 4 most at once

  Scenario: The last 24 hours leave out older rooms
    Given in the last hour 3 people joined a room and 2 of them typed 120 keystrokes
    And 2 days ago a room had 4 people at once
    When Ilya opens the stats page
    And Ilya picks "24 hours"
    Then Ilya sees 1 rooms
    And Ilya sees 2 most at once

  Scenario: Before stats are set up, the page says so
    When Ilya opens the stats page on a server without stats
    Then Ilya reads "Stats are not set up on this server yet."

  Scenario: Sheets that live on are counted too
    Given 3 hours ago someone came back to a sheet that still had letters
    And yesterday 2 sheets were erased
    When Ilya opens the stats page
    Then Ilya sees 1 came back to a sheet
    And Ilya sees 2 sheets erased
